// Support team data. Two databases, one store:
//   Supabase (Postgres)  support-team ACCOUNTS (portal_staff), settings and sessions
//   MongoDB              the CHAT: conversations, messages, bot knowledge base, canned replies, bot misses, handoffs
//                        (layout and indexes: mongodb/support-chat-schema.js, connection: lib/mongo.js)
//
// Kept apart from portal-store.js on purpose (that file was split into small store files and is now only the shared base).
// It receives the main store and uses its database pool for the Supabase part; the accounts table setup is in lib/support-schema.js.
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { getMongoDb } from './mongo.js';
import { COLLECTIONS, SEED_KB, ensureSupportChatSchema } from '../mongodb/support-chat-schema.js';
import { evaluateSpam } from './spam-guard.js';
import { getRetentionPolicy } from './retention.js';
import { createSupportSchema, SUPPORT_TABLES } from './support-schema.js';
import { activePauseUntil } from './support-chat-pause.js';

export { SEED_KB, SUPPORT_TABLES };

const scrypt = promisify(scryptCallback);
export const DEFAULT_STAFF_LIMIT = 5;
export const MAX_STAFF_LIMIT = 50;
export function normalizeStaffLimit(value) {
    const n = Number(value);
    if (!Number.isInteger(n)) return DEFAULT_STAFF_LIMIT;
    return Math.min(MAX_STAFF_LIMIT, Math.max(1, n));
}
const MAX_MESSAGE_LENGTH = 1000;
const MAX_MESSAGES_PER_CONVERSATION = 500;

export const STATUSES = ['bot', 'waiting_staff', 'open', 'waiting_student', 'escalated', 'closed'];
export const CATEGORIES = ['account', 'problem', 'resources', 'other'];


export function normalizeText(value) {
    return String(value ?? '')
        .toLowerCase()
        .normalize('NFKC')
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

// Keyword matching with no paid AI service. A keyword counts when the whole phrase appears in the message
// (longer phrases score higher). Returns the best entry or null.
export function matchKnowledgeBase(text, entries) {
    const haystack = ' ' + normalizeText(text) + ' ';
    if (haystack.trim().length < 2) return null;
    let best = null;
    for (const entry of entries) {
        if (entry.enabled === false) continue;
        let score = 0;
        for (const keyword of String(entry.keywords).split(',')) {
            const phrase = normalizeText(keyword);
            if (phrase.length < 2) continue;
            if (haystack.includes(' ' + phrase + ' ') || (phrase.length >= 4 && haystack.includes(phrase))) {
                score += 1 + phrase.split(' ').length;
            }
        }
        if (score > 0 && (!best || score > best.score)) best = { entry, score };
    }
    return best ? best.entry : null;
}

// Higher number = answered sooner. Students come first; a locked-out person writing as a guest still ranks well.
export function computePriority({ isStudent, category, repeatContact = false }) {
    let priority = isStudent ? 50 : 10;
    if (category === 'account') priority += isStudent ? 20 : 20;
    if (repeatContact) priority += 10;
    return priority;
}

export function cleanMessage(value) {
    const text = String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
    return text.slice(0, MAX_MESSAGE_LENGTH);
}

// The light poll (SUP-30): the widget says what it already has (conversation id, status, newest message id, rated).
// Exactly one query when nothing is new: the owner's newest conversations. Messages are read only when the conversation,
// its status, its rating or its newest message changed. Returns { unchanged: true } or { unchanged: false, conversation, messages }.
export async function pollFromCollections(conversations, where, { conversationId = 0, after = 0, status = '', rated = false } = {}, listMessages) {
    const gone = conversationId ? { unchanged: false, conversation: null, messages: [] } : { unchanged: true };
    if (!where) return gone;
    const docs = await conversations.find(where).sort({ _id: -1 }).limit(5).toArray();
    // Same choice as the open-chat lookup followed by the latest-chat lookup, made from the one query.
    const doc = docs.find(item => item.status !== 'closed') || docs[0] || null;
    if (!doc) return gone;
    const { _id, ...rest } = doc;
    const conversation = { id: _id, ...rest };
    const same = conversation.id === conversationId && conversation.status === status && Boolean(conversation.support_rating) === Boolean(rated);
    // Rows written before last_message_id existed have no number: they take the (second) message query once.
    if (same && Number.isSafeInteger(conversation.last_message_id) && conversation.last_message_id <= after) return { unchanged: true };
    const messages = await listMessages(conversation.id, { after });
    if (same && messages.length === 0) return { unchanged: true };
    return { unchanged: false, conversation, messages };
}

export async function hashPassword(password) {
    const salt = randomBytes(16).toString('hex');
    return { salt, hash: (await scrypt(password, salt, 64)).toString('hex') };
}

export async function verifyPassword(password, salt, hashHex) {
    const expected = Buffer.from(String(hashHex), 'hex');
    if (expected.length !== 64) return false;
    return timingSafeEqual(await scrypt(String(password), String(salt), 64), expected);
}

export function createSupportStore(store) {
    const pool = () => store.getPool();
    const q = (text, params) => pool().query(text, params);
    let settingsMemo = { at: 0, value: null };

    // Supabase side (the support-team accounts table) lives in lib/support-schema.js; the store and the platform schema check are looked up when it runs.
    const { ensure } = createSupportSchema({ getPool: () => store.getPool(), ensurePlatformSchema: () => store.ensurePlatformSchema() });

    // MongoDB side: the chat collections. Indexes and the starting bot answers are created on first use.
    let chatPromise;
    async function chat() {
        if (!chatPromise) {
            chatPromise = (async () => {
                const db = await getMongoDb();
                await ensureSupportChatSchema(db);
                const c = Object.fromEntries(Object.entries(COLLECTIONS).map(([key, name]) => [key, db.collection(name)]));
                return c;
            })().catch(error => { chatPromise = null; throw error; });
        }
        return chatPromise;
    }
    // Next number for a collection's _id (1, 2, 3 ...), so ids and URLs look the same as before.
    async function nextId(c, name) {
        const result = await c.counters.findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
        return (result?.value ?? result).seq;
    }
    const row = doc => {
        if (!doc) return null;
        const { _id, ...rest } = doc;
        return { id: _id, ...rest };
    };
    const escapeRegex = text => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const byText = { collation: { locale: 'en', strength: 2 } };

    // ---------- settings (small, remembered for 15 s per instance) ----------
    async function getSettings() {
        if (settingsMemo.value && Date.now() - settingsMemo.at < 15000) return withPause(settingsMemo.value);
        await ensure();
        const [system, rows] = await Promise.all([
            store.getSystemSettings(),
            q(`SELECT setting_key, setting_value FROM public.portal_system_settings
               WHERE setting_key IN ('support_chat_enabled', 'support_chat_paused_until', 'support_greeting', 'support_staff_limit')`)
        ]);
        const map = Object.fromEntries(rows.rows.map(row => [row.setting_key, row.setting_value]));
        settingsMemo = {
            at: Date.now(),
            value: {
                botEnabled: system.supportBotEnabled === true,
                chatSwitchedOff: map.support_chat_enabled === 'false',
                chatPausedUntil: map.support_chat_paused_until || null,
                chatEnabled: map.support_chat_enabled !== 'false',
                staffLimit: normalizeStaffLimit(map.support_staff_limit ?? DEFAULT_STAFF_LIMIT),
                greeting: map.support_greeting
                    || 'Hi! I am the support assistant. Ask me a question, or press "Talk to the support team" any time to reach a person.'
            }
        };
        return withPause(settingsMemo.value);
    }

    // A timed pause ends by itself: the remembered copy keeps the stored end time, and every read decides again.
    function withPause(base) {
        const until = activePauseUntil(base.chatPausedUntil);
        return { ...base, chatPausedUntil: until, chatEnabled: base.chatSwitchedOff ? false : !until };
    }

    async function saveSettings({ botEnabled, chatEnabled, chatPausedUntil, greeting, staffLimit }, updatedBy) {
        await ensure();
        if (typeof botEnabled === 'boolean') await store.updateSystemSettings({ supportBotEnabled: botEnabled }, updatedBy);
        const upsert = (key, value) => q(
            `INSERT INTO public.portal_system_settings (setting_key, setting_value, updated_by) VALUES ($1, $2, $3)
             ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value,
                 updated_by = EXCLUDED.updated_by, updated_at = NOW()`, [key, value, updatedBy]);
        if (typeof chatEnabled === 'boolean') await upsert('support_chat_enabled', String(chatEnabled));
        if (chatPausedUntil !== undefined) await upsert('support_chat_paused_until', chatPausedUntil === null ? '' : String(chatPausedUntil));
        if (typeof greeting === 'string') await upsert('support_greeting', greeting.trim().slice(0, 400));
        if (staffLimit !== undefined) await upsert('support_staff_limit', String(normalizeStaffLimit(staffLimit)));
        settingsMemo = { at: 0, value: null };
    }

    // ---------- staff accounts ----------
    async function listStaff() {
        await ensure();
        return (await q(`SELECT id, username, display_name, email, role, active, approval, must_change_password, last_login_at, created_by, created_at
                         FROM public.portal_staff ORDER BY (approval = 'pending') DESC, active DESC, LOWER(username)`)).rows;
    }
    async function findStaff(username) {
        await ensure();
        return (await q('SELECT * FROM public.portal_staff WHERE LOWER(username) = LOWER($1)', [username])).rows[0] || null;
    }
    // pending = the person asked for the account themselves: inactive until an admin approves, and they keep the password they chose.
    async function createStaff({ username, displayName, email, role, password, pending = false }, createdBy) {
        await ensure();
        const { salt, hash } = await hashPassword(password);
        const result = await q(
            `INSERT INTO public.portal_staff (username, display_name, email, password_salt, password_hash, role, created_by, active, approval, must_change_password)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT DO NOTHING RETURNING id`,
            [username, displayName, email || null, salt, hash, role, createdBy, !pending, pending ? 'pending' : 'approved', !pending]
        );
        return result.rowCount === 1;
    }
    async function countStaff() {
        await ensure();
        const r = await q(`SELECT COUNT(*) FILTER (WHERE role = 'support' AND active AND approval = 'approved')::INT AS active,
                                  COUNT(*) FILTER (WHERE approval = 'pending')::INT AS pending FROM public.portal_staff`);
        return r.rows[0];
    }
    async function approveStaff(id) {
        await ensure();
        const r = await q(`UPDATE public.portal_staff SET active = TRUE, approval = 'approved' WHERE id = $1 AND approval = 'pending' RETURNING username`, [id]);
        return r.rows[0] || null;
    }
    async function rejectStaff(id) {
        await ensure();
        const r = await q(`DELETE FROM public.portal_staff WHERE id = $1 AND approval = 'pending' RETURNING username`, [id]);
        return r.rows[0] || null;
    }
    async function setStaffActive(id, active) {
        await ensure();
        const result = await q('UPDATE public.portal_staff SET active = $2 WHERE id = $1 RETURNING username', [id, active]);
        if (result.rowCount && !active) {
            await q("DELETE FROM public.portal_sessions WHERE username = $1 AND session_type = 'staff'", [result.rows[0].username]);
            store.clearSessionCache?.(); // the remembered session answer must not outlive the removed session
        }
        return result.rowCount === 1;
    }
    async function setStaffPassword(id, password, mustChange = false) {
        await ensure();
        const { salt, hash } = await hashPassword(password);
        const result = await q(
            `UPDATE public.portal_staff SET password_salt = $2, password_hash = $3, must_change_password = $4 WHERE id = $1 RETURNING username`,
            [id, salt, hash, mustChange]
        );
        if (result.rowCount) {
            await q("DELETE FROM public.portal_sessions WHERE username = $1 AND session_type = 'staff'", [result.rows[0].username]);
            store.clearSessionCache?.();
        }
        return result.rowCount === 1;
    }
    async function touchStaffLogin(id) {
        await q('UPDATE public.portal_staff SET last_login_at = NOW() WHERE id = $1', [id]);
    }

    // ---------- conversations (MongoDB) ----------
    // student -> their own chats; guest -> chats started with the same guest key
    const ownerFilter = ({ studentUsername, guestKey }) => {
        const options = [];
        if (studentUsername) options.push({ student_username: studentUsername });
        if (!studentUsername && guestKey) options.push({ guest_key: guestKey });
        return options.length ? { $or: options } : null;
    };

    async function findOpenConversation(owner) {
        const where = ownerFilter(owner);
        if (!where) return null;
        const c = await chat();
        const docs = await c.conversations.find({ status: { $ne: 'closed' }, ...where }).sort({ _id: -1 }).limit(1).toArray();
        return row(docs[0]);
    }

    async function findLatestConversation(owner) {
        const where = ownerFilter(owner);
        if (!where) return null;
        const c = await chat();
        return row(await c.conversations.find(where).sort({ _id: -1 }).limit(1).next());
    }

    async function countRecentConversations(owner, hours = 24) {
        const where = ownerFilter(owner);
        if (!where) return 0;
        const c = await chat();
        return c.conversations.countDocuments({ created_at: { $gt: new Date(Date.now() - hours * 3600 * 1000) }, ...where });
    }

    async function createConversation({ studentUsername = null, guestKey = null, contactEmail = null, category = 'other', subject = '', startWithBot = false }) {
        const c = await chat();
        maybePurge();
        const repeat = (await countRecentConversations({ studentUsername, guestKey })) > 0;
        const priority = computePriority({ isStudent: Boolean(studentUsername), category, repeatContact: repeat });
        const now = new Date();
        const doc = {
            _id: await nextId(c, 'conversations'),
            student_username: studentUsername,
            guest_key: studentUsername ? null : guestKey,
            contact_email: contactEmail,
            category: CATEGORIES.includes(category) ? category : 'other',
            subject: String(subject).slice(0, 120),
            status: startWithBot ? 'bot' : 'waiting_staff',
            priority,
            assigned_staff: null,
            unmatched_count: 0,
            last_message_at: now,
            last_message_id: 0,
            first_response_at: null,
            closed_at: null,
            created_at: now
        };
        await c.conversations.insertOne(doc);
        return row(doc);
    }

    async function getConversation(id) {
        if (!Number.isSafeInteger(id)) return null;
        const c = await chat();
        return row(await c.conversations.findOne({ _id: id }));
    }

    function ownsConversation(conversation, { studentUsername, guestKey }) {
        if (!conversation) return false;
        if (conversation.student_username) return conversation.student_username === studentUsername;
        return Boolean(guestKey) && conversation.guest_key === guestKey;
    }

    async function addMessage(conversationId, { senderType, senderName = null, body, isInternal = false, kbId = null }) {
        const text = cleanMessage(body);
        if (!text) return null;
        const c = await chat();
        if (await c.messages.countDocuments({ conversation_id: conversationId }) >= MAX_MESSAGES_PER_CONVERSATION) return null;
        const message = {
            _id: await nextId(c, 'messages'),
            conversation_id: conversationId,
            sender_type: senderType,
            sender_name: senderName,
            body: text,
            is_internal: Boolean(isInternal),
            kb_id: kbId,
            helpful: null,
            created_at: new Date()
        };
        await c.messages.insertOne(message);
        if (!isInternal) {
            // last_message_id lets a poll tell "nothing new" from the conversation row alone ($max: two writers never lower it).
            await c.conversations.updateOne({ _id: conversationId }, { $set: { last_message_at: new Date() }, $max: { last_message_id: message._id } });
            if (senderType === 'student' || senderType === 'guest') {
                await c.conversations.updateOne({ _id: conversationId, subject: '' }, { $set: { subject: text.slice(0, 120) } });
            }
        }
        return row(message);
    }

    async function listMessages(conversationId, { after = 0, includeInternal = false, limit = 100 } = {}) {
        const c = await chat();
        const where = { conversation_id: conversationId, _id: { $gt: after } };
        if (!includeInternal) where.is_internal = false;
        return (await c.messages.find(where).sort({ _id: 1 }).limit(Math.min(limit, 200)).toArray()).map(row);
    }

    // The light poll the student widget uses (GET /api/support/poll); the rules are in pollFromCollections() above, so they can be tested without MongoDB.
    async function pollChanges(owner, state = {}) {
        const where = ownerFilter(owner);
        if (!where) return pollFromCollections(null, null, state, listMessages);
        const c = await chat();
        return pollFromCollections(c.conversations, where, state, listMessages);
    }

    async function hasPublicStaffReply(conversationId) {
        const c = await chat();
        return Boolean(await c.messages.findOne({
            conversation_id: conversationId, sender_type: 'staff', is_internal: false
        }, { projection: { _id: 1 } }));
    }

    async function setStatus(id, status, extra = {}) {
        if (!STATUSES.includes(status)) throw new TypeError('Unknown conversation status.');
        const c = await chat();
        const now = new Date();
        const result = await c.conversations.findOneAndUpdate({ _id: id }, [{
            $set: {
                status,
                closed_at: status === 'closed' ? now : null,
                assigned_staff: extra.assignTo != null ? { $literal: extra.assignTo } : '$assigned_staff',
                first_response_at: extra.firstResponse === true ? { $ifNull: ['$first_response_at', now] } : '$first_response_at',
                priority: extra.priority != null ? { $literal: extra.priority } : '$priority'
            }
        }], { returnDocument: 'after' });
        return row(result?.value ?? result);
    }

    async function assign(id, staffName) {
        const c = await chat();
        const result = await c.conversations.updateOne({ _id: id }, { $set: { assigned_staff: staffName || null } });
        return result.matchedCount === 1;
    }

    async function noteUnmatched(id) {
        const c = await chat();
        const result = await c.conversations.findOneAndUpdate({ _id: id },
            [{ $set: { unmatched_count: { $min: [{ $add: ['$unmatched_count', 1] }, 100] } } }], { returnDocument: 'after' });
        return (result?.value ?? result)?.unmatched_count || 0;
    }

    async function recordMiss(question) {
        const text = normalizeText(question).slice(0, 200);
        if (text.length < 3) return;
        const c = await chat();
        await c.misses.updateOne({ _id: text }, { $inc: { times: 1 }, $set: { last_seen: new Date() } }, { upsert: true });
        const extra = await c.misses.find({}, { projection: { _id: 1 } }).sort({ last_seen: -1 }).skip(300).toArray();
        if (extra.length) await c.misses.deleteMany({ _id: { $in: extra.map(doc => doc._id) } });
    }

    async function listInbox({ filter = 'all', staffName = null, search = '', limit = 100 } = {}) {
        const c = await chat();
        const where = {};
        if (filter === 'all') where.status = { $nin: ['closed', 'bot'] };
        else if (filter === 'mine') {
            if (!staffName) return [];
            where.assigned_staff = staffName;
            where.status = { $ne: 'closed' };
        } else if (filter === 'unassigned') {
            where.assigned_staff = null;
            where.status = { $in: ['waiting_staff', 'open'] };
        } else if (['waiting_student', 'escalated', 'bot', 'closed'].includes(filter)) where.status = filter;
        else return [];
        const term = String(search).slice(0, 60);
        if (term) {
            const rx = new RegExp(escapeRegex(term), 'i');
            where.$or = [{ subject: rx }, { student_username: rx }, { contact_email: rx }];
        }
        const docs = await c.conversations.find(where).sort({ priority: -1, last_message_at: 1 }).limit(Math.min(limit, 200)).toArray();
        if (!docs.length) return [];
        const latest = await c.messages.aggregate([
            { $match: { conversation_id: { $in: docs.map(doc => doc._id) }, is_internal: false } },
            { $sort: { _id: -1 } },
            { $group: { _id: '$conversation_id', body: { $first: '$body' } } }
        ]).toArray();
        const lastBody = new Map(latest.map(item => [item._id, String(item.body).slice(0, 140)]));
        return docs.map(doc => ({
            id: doc._id,
            student_username: doc.student_username,
            is_guest: doc.guest_key != null,
            contact_email: doc.contact_email,
            category: doc.category,
            subject: doc.subject,
            status: doc.status,
            priority: doc.priority,
            assigned_staff: doc.assigned_staff,
            last_message_at: doc.last_message_at,
            created_at: doc.created_at,
            last_message: lastBody.get(doc._id) ?? null
        }));
    }

    async function getStats() {
        const c = await chat();
        const since = new Date(Date.now() - 7 * 86400 * 1000);
        const inStatus = (...list) => ({ $in: ['$status', list] });
        const flag = condition => ({ $sum: { $cond: [condition, 1, 0] } });
        const unassigned = { $eq: [{ $ifNull: ['$assigned_staff', null] }, null] };
        const [counts, oldest, response, kbTotals, misses, handoffs, supportRatings] = await Promise.all([
            c.conversations.aggregate([{ $group: {
                _id: null,
                active: flag(inStatus('waiting_staff', 'open', 'escalated')),
                waiting: flag(inStatus('waiting_staff')),
                escalated: flag(inStatus('escalated')),
                with_bot: flag(inStatus('bot')),
                unassigned: flag({ $and: [inStatus('waiting_staff', 'open'), unassigned] }),
                opened_7d: flag({ $gt: ['$created_at', since] }),
                closed_7d: flag({ $gt: ['$closed_at', since] }),
                bot_only_7d: flag({ $and: [{ $gt: ['$created_at', since] }, inStatus('bot', 'closed'), { $eq: [{ $ifNull: ['$first_response_at', null] }, null] }] }),
                open_guests: flag({ $and: [{ $eq: [{ $ifNull: ['$student_username', null] }, null] }, { $ne: ['$status', 'closed'] }] })
            } }]).toArray(),
            c.conversations.find({ status: 'waiting_staff' }).sort({ last_message_at: 1 }).limit(1).toArray(),
            c.conversations.aggregate([
                { $match: { first_response_at: { $gt: since } } },
                { $group: { _id: null, avg: { $avg: { $subtract: ['$first_response_at', '$created_at'] } } } }
            ]).toArray(),
            c.kb.aggregate([{ $group: { _id: null, helpful: { $sum: '$helpful' }, unhelpful: { $sum: '$unhelpful' } } }]).toArray(),
            c.misses.find({}).sort({ times: -1, last_seen: -1 }).limit(8).toArray(),
            c.handoffs.countDocuments({ status: 'open' }),
            c.conversations.aggregate([
                { $match: { 'support_rating.score': { $gte: 1, $lte: 5 } } },
                { $group: { _id: null, average: { $avg: '$support_rating.score' }, count: { $sum: 1 } } }
            ]).toArray()
        ]);
        const n = counts[0] || {};
        return {
            active: n.active || 0, waiting: n.waiting || 0, escalated: n.escalated || 0, with_bot: n.with_bot || 0,
            unassigned: n.unassigned || 0, opened_7d: n.opened_7d || 0, closed_7d: n.closed_7d || 0,
            bot_only_7d: n.bot_only_7d || 0,
            oldest_wait_s: oldest[0] ? Math.max(0, Math.round((Date.now() - oldest[0].last_message_at.getTime()) / 1000)) : 0,
            avg_first_response_s: response[0] ? Math.round((response[0].avg || 0) / 1000) : 0,
            open_guests: n.open_guests || 0,
            helpful: kbTotals[0]?.helpful || 0,
            unhelpful: kbTotals[0]?.unhelpful || 0,
            support_rating_average: supportRatings[0]?.average ?? null,
            support_rating_count: supportRatings[0]?.count || 0,
            misses: misses.map(doc => ({ question: doc._id, times: doc.times })),
            openHandoffs: handoffs
        };
    }

    async function countOpenAdminHandoffs() {
        const c = await chat();
        return c.handoffs.countDocuments({
            status: 'open',
            kind: { $in: ['support_to_admin', 'student_to_support'] }
        });
    }

    // Removes chat data that passed its retention limit (lib/retention.js). Called daily by the cron job and on demand by an admin.
    // Returns how many documents were removed from each collection.
    async function purgeOld(policy = getRetentionPolicy()) {
        const c = await chat();
        const ago = days => new Date(Date.now() - days * 86400 * 1000);
        const out = { conversations: 0, messages: 0, handoffs: 0, botMisses: 0 };
        const open = ['waiting_staff', 'open', 'waiting_student', 'escalated'];
        const old = await c.conversations.find({ $or: [
            { status: 'closed', closed_at: { $lt: ago(policy.supportClosedDays) } },
            { status: 'closed', closed_at: null, last_message_at: { $lt: ago(policy.supportClosedDays) } },
            { status: 'bot', last_message_at: { $lt: ago(policy.supportBotOnlyDays) } },
            { status: { $in: open }, last_message_at: { $lt: ago(policy.supportStaleDays) } }
        ] }, { projection: { _id: 1 } }).limit(2000).toArray();
        if (old.length) {
            const ids = old.map(doc => doc._id);
            out.messages = (await c.messages.deleteMany({ conversation_id: { $in: ids } })).deletedCount;
            await c.handoffs.updateMany({ conversation_id: { $in: ids } }, { $set: { conversation_id: null } });
            out.conversations = (await c.conversations.deleteMany({ _id: { $in: ids } })).deletedCount;
        }
        const finishedBefore = ago(policy.supportHandoffDays);
        out.handoffs = (await c.handoffs.deleteMany({
            status: { $in: ['answered', 'closed'] },
            $or: [{ resolved_at: { $lt: finishedBefore } }, { resolved_at: null, created_at: { $lt: finishedBefore } }]
        })).deletedCount;
        out.botMisses = (await c.misses.deleteMany({ last_seen: { $lt: ago(policy.supportMissDays) } })).deletedCount;
        lastPurgeAt = Date.now();
        return out;
    }
    // Safety net when the daily cron is not set up: clean at most once every 6 hours per server instance, in the background.
    let lastPurgeAt = 0;
    function maybePurge() {
        if (Date.now() - lastPurgeAt < 6 * 3600 * 1000) return;
        lastPurgeAt = Date.now();
        purgeOld().catch(error => console.error('Support chat clean-up failed:', error.code || error.message));
    }

    // Admin-only. scope: 'finished' = closed chats, 'all' = every student support chat; 'handoffs' = support <-> admin escalations
    // that are answered or closed, 'all-handoffs' = every escalation including open ones. Returns counts.
    async function clearChats(scope) {
        const c = await chat();
        const out = { conversations: 0, messages: 0, handoffs: 0 };
        if (scope === 'finished' || scope === 'all') {
            const filter = scope === 'finished' ? { status: 'closed' } : {};
            const ids = (await c.conversations.find(filter, { projection: { _id: 1 } }).toArray()).map(doc => doc._id);
            if (ids.length) {
                out.messages = (await c.messages.deleteMany({ conversation_id: { $in: ids } })).deletedCount;
                await c.handoffs.updateMany({ conversation_id: { $in: ids } }, { $set: { conversation_id: null } });
                out.conversations = (await c.conversations.deleteMany({ _id: { $in: ids } })).deletedCount;
            }
        } else if (scope === 'handoffs' || scope === 'all-handoffs') {
            const filter = scope === 'handoffs' ? { status: { $in: ['answered', 'closed'] } } : {};
            out.handoffs = (await c.handoffs.deleteMany(filter)).deletedCount;
        } else {
            throw new TypeError('Unknown clear scope.');
        }
        return out;
    }

    // Size of the MongoDB database and its collections, for Admin > Data & storage.
    async function getStorageReport() {
        const db = await getMongoDb();
        const stats = await db.command({ dbStats: 1, scale: 1 });
        const limitMb = Number(process.env.MONGODB_STORAGE_LIMIT_MB) > 0 ? Number(process.env.MONGODB_STORAGE_LIMIT_MB) : 512;
        const c = await chat();
        const counts = Object.fromEntries(await Promise.all(['conversations', 'messages', 'handoffs', 'misses'].map(async key => [key, await c[key].estimatedDocumentCount()])));
        return { usedBytes: Number(stats.storageSize || 0) + Number(stats.indexSize || 0), limitBytes: limitMb * 1024 * 1024, counts };
    }

    // ---------- spam guard (rules: lib/spam-guard.js, state: one small document per person, auto-removed by a TTL index) ----------
    async function checkSpam(ownerKey, text, { isStudent = false } = {}) {
        const c = await chat();
        const now = Date.now();
        const state = await c.spam.findOne({ _id: String(ownerKey) });
        const verdict = evaluateSpam({ state, text, now, isStudent });
        const { _id, expires_at, ...clean } = verdict.state;
        await c.spam.updateOne({ _id: String(ownerKey) }, { $set: { ...clean, expires_at: new Date(now + 24 * 3600 * 1000) } }, { upsert: true });
        return verdict;
    }

    // ---------- bot knowledge base & canned replies ----------
    async function listKb({ onlyEnabled = false } = {}) {
        const c = await chat();
        return (await c.kb.find(onlyEnabled ? { enabled: true } : {}).sort({ title: 1 }).collation(byText.collation).toArray()).map(row);
    }
    async function saveKb({ id = null, title, keywords, answer, linkUrl = null, enabled = true }) {
        const c = await chat();
        const link = linkUrl && /^(\/[^\s/][^\s]*|https:\/\/[^\s]+)$/.test(linkUrl) ? linkUrl : null;
        if (id) {
            const result = await c.kb.updateOne({ _id: id }, { $set: { title, keywords, answer, link_url: link, enabled: Boolean(enabled), updated_at: new Date() } });
            return result.matchedCount === 1;
        }
        await c.kb.insertOne({
            _id: await nextId(c, 'kb'), title, keywords, answer, link_url: link, enabled: Boolean(enabled),
            hits: 0, helpful: 0, unhelpful: 0, updated_at: new Date()
        });
        return true;
    }
    async function deleteKb(id) {
        const c = await chat();
        return (await c.kb.deleteOne({ _id: id })).deletedCount === 1;
    }
    async function bumpKb(id, field) {
        if (!['hits', 'helpful', 'unhelpful'].includes(field) || !id) return;
        const c = await chat();
        await c.kb.updateOne({ _id: id }, { $inc: { [field]: 1 } });
    }
    async function rateMessage(conversationId, messageId, value) {
        const c = await chat();
        const result = await c.messages.findOneAndUpdate(
            { _id: messageId, conversation_id: conversationId, sender_type: 'bot' },
            { $set: { helpful: value > 0 ? 1 : -1 } }, { returnDocument: 'after' });
        const message = result?.value ?? result;
        if (!message) return false;
        await bumpKb(message.kb_id, value > 0 ? 'helpful' : 'unhelpful');
        return true;
    }
    async function rateSupportConversation(conversationId, owner, score) {
        if (!Number.isSafeInteger(conversationId) || conversationId < 1 || !Number.isInteger(score) || score < 1 || score > 5) return false;
        const where = ownerFilter(owner);
        if (!where) return false;
        const c = await chat();
        const conversation = await c.conversations.findOne({ _id: conversationId, status: 'closed', ...where });
        if (!conversation) return false;
        if (!await hasPublicStaffReply(conversationId)) return false;
        const result = await c.conversations.updateOne(
            { _id: conversationId, status: 'closed', support_rating: { $exists: false }, ...where },
            { $set: { support_rating: { score, rated_at: new Date() } } }
        );
        return result.modifiedCount === 1;
    }
    async function listCanned() {
        const c = await chat();
        return (await c.canned.find({}).sort({ title: 1 }).collation(byText.collation).toArray()).map(row);
    }
    async function saveCanned({ id = null, title, body }) {
        const c = await chat();
        if (id) return (await c.canned.updateOne({ _id: id }, { $set: { title, body } })).matchedCount === 1;
        await c.canned.insertOne({ _id: await nextId(c, 'canned'), title, body });
        return true;
    }
    async function deleteCanned(id) {
        const c = await chat();
        return (await c.canned.deleteOne({ _id: id })).deletedCount === 1;
    }

    // ---------- escalation to admin ----------
    async function createHandoff({ conversationId, title, body, createdBy }) {
        const c = await chat();
        const id = await nextId(c, 'handoffs');
        await c.handoffs.insertOne({
            _id: id, kind: 'support_to_admin', status: 'open', title: String(title).slice(0, 160), body: String(body).slice(0, 1000),
            conversation_id: conversationId ?? null, created_by: createdBy, resolution: null, resolved_by: null,
            created_at: new Date(), resolved_at: null
        });
        return id;
    }
    async function createStudentEscalation({ conversation, reason }) {
        if (!conversation || !Number.isSafeInteger(Number(conversation.id))) return null;
        const c = await chat();
        const conversationId = Number(conversation.id);
        const existing = await c.handoffs.findOne({
            kind: 'student_to_support',
            conversation_id: conversationId,
            status: 'open'
        });
        if (existing) return existing._id;

        const body = String(reason || conversation.subject || 'Student requested support.').trim().slice(0, 1000);
        const id = await nextId(c, 'handoffs');
        const createdAt = new Date();
        try {
            await c.handoffs.insertOne({
                _id: id,
                kind: 'student_to_support',
                status: 'open',
                title: String(conversation.subject || body || 'Student support request').slice(0, 160),
                body,
                escalation_reason: body,
                conversation_id: conversationId,
                student_username: conversation.student_username || null,
                contact_email: conversation.contact_email || null,
                category: conversation.category || 'other',
                created_by: conversation.student_username || conversation.contact_email || 'Guest',
                resolution: null,
                resolved_by: null,
                created_at: createdAt,
                resolved_at: null
            });
            return id;
        } catch (error) {
            if (error.code !== 11000) throw error;
            const duplicate = await c.handoffs.findOne({
                kind: 'student_to_support',
                conversation_id: conversationId,
                status: 'open'
            });
            if (!duplicate) throw error;
            return duplicate._id;
        }
    }
    async function listHandoffs(status = 'open') {
        const c = await chat();
        const docs = await c.handoffs.find(status === 'all' ? {} : { status }).sort({ created_at: -1 }).limit(100).toArray();
        const ids = [...new Set(docs.map(doc => doc.conversation_id).filter(id => id != null))];
        const chats = ids.length ? await c.conversations.find({ _id: { $in: ids } }, {
            projection: { student_username: 1, guest_key: 1, contact_email: 1, category: 1, subject: 1 }
        }).toArray() : [];
        const byId = new Map(chats.map(doc => [doc._id, doc]));
        return docs.map(doc => {
            const conversation = byId.get(doc.conversation_id);
            const messages = Array.isArray(doc.messages) ? doc.messages : [];
            const isStudentRequest = doc.kind === 'student_to_support';
            return {
                ...row(doc),
                messages: [
                    { sender: doc.created_by, role: isStudentRequest ? 'student' : 'support', body: doc.body, created_at: doc.created_at },
                    ...messages,
                    ...(doc.resolution && !messages.some(message => message.body === doc.resolution)
                        ? [{ sender: doc.resolved_by || 'Admin', role: 'admin', body: doc.resolution, created_at: doc.resolved_at || doc.created_at }]
                        : [])
                ],
                student_username: doc.student_username ?? conversation?.student_username ?? null,
                contact_email: doc.contact_email ?? conversation?.contact_email ?? null,
                category: doc.category ?? conversation?.category ?? null,
                subject: conversation?.subject ?? doc.title,
                is_guest: !doc.student_username && (conversation?.guest_key != null || Boolean(doc.contact_email))
            };
        });
    }
    async function addHandoffMessage(id, { sender, role, body }) {
        const message = String(body ?? '').trim().slice(0, 1000);
        if (!Number.isSafeInteger(id) || id < 1 || !message || !['admin', 'support'].includes(role)) return false;
        const c = await chat();
        const result = await c.handoffs.updateOne(
            { _id: id, status: 'open' },
            { $push: { messages: { sender: String(sender).slice(0, 120), role, body: message, created_at: new Date() } },
                $set: { updated_at: new Date() } }
        );
        return result.matchedCount === 1;
    }
    async function resolveHandoff(id, resolution, resolvedBy) {
        const c = await chat();
        const result = await c.handoffs.findOneAndUpdate({ _id: id, status: 'open' },
            { $set: { status: 'answered', resolution: String(resolution).slice(0, 1000), resolved_by: resolvedBy, resolved_at: new Date() } },
            { returnDocument: 'after' });
        const doc = result?.value ?? result;
        return doc ? { id: doc._id, conversation_id: doc.conversation_id, title: doc.title, created_by: doc.created_by } : null;
    }

    // ---------- backup: every chat as plain objects (used by /team/support/export, admin only) ----------
    // Contains student e-mails and chat text. The Supabase backup does NOT include MongoDB, so this is the way to keep a copy.
    async function exportAll() {
        const c = await chat();
        const [conversations, messages, kb, canned, handoffs] = await Promise.all([
            c.conversations.find({}).sort({ _id: 1 }).toArray(), c.messages.find({}).sort({ _id: 1 }).toArray(),
            c.kb.find({}).sort({ _id: 1 }).toArray(), c.canned.find({}).sort({ _id: 1 }).toArray(), c.handoffs.find({}).sort({ _id: 1 }).toArray()
        ]);
        return { exported_at: new Date().toISOString(), counts: { conversations: conversations.length, messages: messages.length }, conversations: conversations.map(row), messages: messages.map(row), bot_answers: kb.map(row), saved_replies: canned.map(row), handoffs: handoffs.map(row) };
    }

    // A student's username was corrected by the admin: their chats and handoffs follow the new name.
    async function renameStudent(oldUsername, newUsername) {
        const c = await chat();
        await c.conversations.updateMany({ student_username: oldUsername }, { $set: { student_username: newUsername } });
        await c.handoffs.updateMany({ student_username: oldUsername }, { $set: { student_username: newUsername } });
    }

    return {
        renameStudent, ensure, getSettings, saveSettings, listStaff, findStaff, createStaff, countStaff, approveStaff, rejectStaff, setStaffActive, setStaffPassword, touchStaffLogin,
        findOpenConversation, findLatestConversation, countRecentConversations, createConversation, getConversation, ownsConversation, addMessage,
        listMessages, pollChanges, hasPublicStaffReply, setStatus, assign, noteUnmatched, recordMiss, listInbox, getStats, countOpenAdminHandoffs, purgeOld, clearChats, getStorageReport, checkSpam,
        listKb, saveKb, deleteKb, rateMessage, rateSupportConversation, bumpKb, listCanned, saveCanned, deleteCanned,
        createHandoff, createStudentEscalation, listHandoffs, addHandoffMessage, resolveHandoff, exportAll
    };
}
