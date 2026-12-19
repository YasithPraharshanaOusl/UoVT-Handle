// The support CHAT kept in the main database (MySQL / MariaDB or PostgreSQL), or in another named connection (SUPPORT_CHAT_CONNECTION).
// It offers exactly the functions of lib/support-chat-mongo.js, with the same answers, so the rest of the app cannot tell which one it talks to.
// Chosen by SUPPORT_CHAT_DB=database, or automatically when no MongoDB connection string is set (lib/support-chat-config.js).
//
// The SQL is the app's usual PostgreSQL dialect; on MySQL / MariaDB the database module translates it (database/dialect). The tables are
// in lib/support-chat-sql.js (PostgreSQL creates them by itself the first time, MySQL gets them from `npm run setup:db`).
// Row ids are numbers here too: BIGINT ids arrive as text from both drivers, so every row goes through a small mapper first.
import { SEED_KB, planSeedUpgrade } from './support-chat-seed.js';
import { createSupportChatTables } from './support-chat-sql.js';
import { evaluateSpam } from './spam-guard.js';
import { getRetentionPolicy } from './retention.js';
import { CATEGORIES, STATUSES, MAX_MESSAGES_PER_CONVERSATION, cleanMessage, computePriority, normalizeText, pollFromRows } from './support-chat-rules.js';

const num = value => (value == null ? value : Number(value));
const when = value => (value == null || value instanceof Date ? value : new Date(value));
const validId = id => Number.isSafeInteger(id) && id > 0;
const DAY_MS = 86400 * 1000;

function conversationRow(r) {
    if (!r) return null;
    const out = {
        id: num(r.id), student_username: r.student_username ?? null, guest_key: r.guest_key ?? null, contact_email: r.contact_email ?? null,
        category: r.category, subject: r.subject, status: r.status, priority: num(r.priority), assigned_staff: r.assigned_staff ?? null,
        unmatched_count: num(r.unmatched_count), last_message_at: when(r.last_message_at), last_message_id: num(r.last_message_id),
        first_response_at: when(r.first_response_at) ?? null, closed_at: when(r.closed_at) ?? null, created_at: when(r.created_at)
    };
    if (r.support_rating_score != null) out.support_rating = { score: num(r.support_rating_score), rated_at: when(r.support_rating_at) };
    return out;
}
const messageRow = r => r && ({
    id: num(r.id), conversation_id: num(r.conversation_id), sender_type: r.sender_type, sender_name: r.sender_name ?? null, body: r.body,
    is_internal: Boolean(r.is_internal), kb_id: num(r.kb_id) ?? null, helpful: num(r.helpful) ?? null, created_at: when(r.created_at)
});
const kbRow = r => r && ({
    id: num(r.id), title: r.title, keywords: r.keywords, answer: r.answer, link_url: r.link_url ?? null, enabled: Boolean(r.enabled),
    hits: num(r.hits), helpful: num(r.helpful), unhelpful: num(r.unhelpful), updated_at: when(r.updated_at)
});
const cannedRow = r => r && ({ id: num(r.id), title: r.title, body: r.body });
const handoffRow = r => r && ({
    id: num(r.id), kind: r.kind, status: r.status, title: r.title, body: r.body, escalation_reason: r.escalation_reason ?? null,
    conversation_id: num(r.conversation_id) ?? null, student_username: r.student_username ?? null, contact_email: r.contact_email ?? null,
    category: r.category ?? null, created_by: r.created_by, resolution: r.resolution ?? null, resolved_by: r.resolved_by ?? null,
    created_at: when(r.created_at), resolved_at: when(r.resolved_at) ?? null, updated_at: when(r.updated_at) ?? null
});

/** "$3, $4, $5" for a list of values that starts at parameter number `from`. */
const placeholders = (values, from) => values.map((_, i) => `$${from + i}`).join(', ');
const chunks = (list, size = 400) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** options: { getPool } (a function that returns the pool of the connection that holds the chat tables). */
export function createDatabaseChat({ getPool }) {
    let readyPromise;
    // Tables (PostgreSQL: created when missing; MySQL: must come from setup:db) and the starting bot answers, once per server instance.
    function ready() {
        if (!readyPromise) {
            readyPromise = (async () => {
                const pool = getPool();
                await createSupportChatTables(pool);
                await seedKnowledgeBase(pool);
            })().catch(error => { readyPromise = null; throw error; });
        }
        return readyPromise;
    }
    // The first start puts the starting answers in; a later version of the bot adds its new answers once (marker support-chat-seed-v2).
    // The marker rows are claimed and the answers written in one transaction, so two servers starting together cannot both seed, an admin who
    // deletes an answer is not given it back, and an answer a person has edited is never overwritten (lib/support-chat-seed.js, planSeedUpgrade).
    async function seedKnowledgeBase(pool) {
        const seeded = await pool.query("SELECT migration_id FROM portal_migrations WHERE migration_id IN ('support-chat-seed-v1', 'support-chat-seed-v2')");
        if (seeded.rows.length >= 2) return;
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const first = await client.query("INSERT INTO portal_migrations (migration_id) VALUES ('support-chat-seed-v1') ON CONFLICT DO NOTHING");
            const second = await client.query("INSERT INTO portal_migrations (migration_id) VALUES ('support-chat-seed-v2') ON CONFLICT DO NOTHING");
            if (first.rowCount === 1 || second.rowCount === 1) {
                const existing = await client.query('SELECT title, keywords, answer FROM portal_support_kb');
                if (!existing.rows.length) {
                    if (first.rowCount === 1) {
                        for (const [title, keywords, answer, link] of SEED_KB) {
                            await client.query('INSERT INTO portal_support_kb (title, keywords, answer, link_url) VALUES ($1, $2, $3, $4)', [title, keywords, answer, link]);
                        }
                    }
                } else if (second.rowCount === 1) {
                    const plan = planSeedUpgrade(existing.rows);
                    for (const [title, keywords, answer, link] of plan.insert) {
                        await client.query('INSERT INTO portal_support_kb (title, keywords, answer, link_url) VALUES ($1, $2, $3, $4)', [title, keywords, answer, link]);
                    }
                    for (const item of plan.update) {
                        await client.query('UPDATE portal_support_kb SET keywords = $2, answer = $3, link_url = $4, updated_at = $5 WHERE title = $1', [item.title, item.keywords, item.answer, item.link, new Date()]);
                    }
                }
            }
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }
    const q = async (text, params) => { await ready(); return getPool().query(text, params); };

    // student -> their own chats; guest -> chats started with the same guest key. Returns { sql, params } or null (nobody to look for).
    const ownerWhere = ({ studentUsername, guestKey } = {}, from = 1) => {
        if (studentUsername) return { sql: `student_username = $${from}`, params: [studentUsername] };
        if (guestKey) return { sql: `guest_key = $${from}`, params: [guestKey] };
        return null;
    };

    // ---------- conversations ----------
    async function findOpenConversation(owner) {
        const who = ownerWhere(owner);
        if (!who) return null;
        return conversationRow((await q(`SELECT * FROM portal_support_conversations WHERE status <> 'closed' AND ${who.sql} ORDER BY id DESC LIMIT 1`, who.params)).rows[0]);
    }

    async function findLatestConversation(owner) {
        const who = ownerWhere(owner);
        if (!who) return null;
        return conversationRow((await q(`SELECT * FROM portal_support_conversations WHERE ${who.sql} ORDER BY id DESC LIMIT 1`, who.params)).rows[0]);
    }

    async function countRecentConversations(owner, hours = 24) {
        const who = ownerWhere(owner);
        if (!who) return 0;
        const result = await q(`SELECT COUNT(*)::INT AS total FROM portal_support_conversations WHERE created_at > $2 AND ${who.sql}`, [...who.params, new Date(Date.now() - hours * 3600 * 1000)]);
        return num(result.rows[0].total);
    }

    async function createConversation({ studentUsername = null, guestKey = null, contactEmail = null, category = 'other', subject = '', startWithBot = false }) {
        await ready();
        maybePurge();
        const repeat = (await countRecentConversations({ studentUsername, guestKey })) > 0;
        const priority = computePriority({ isStudent: Boolean(studentUsername), category, repeatContact: repeat });
        const now = new Date();
        const result = await q(
            `INSERT INTO portal_support_conversations (student_username, guest_key, contact_email, category, subject, status, priority, last_message_at, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING *`,
            [studentUsername, studentUsername ? null : guestKey, contactEmail, CATEGORIES.includes(category) ? category : 'other',
                String(subject).slice(0, 120), startWithBot ? 'bot' : 'waiting_staff', priority, now]
        );
        return conversationRow(result.rows[0]);
    }

    async function getConversation(id) {
        if (!validId(id)) return null;
        return conversationRow((await q('SELECT * FROM portal_support_conversations WHERE id = $1', [id])).rows[0]);
    }

    async function addMessage(conversationId, { senderType, senderName = null, body, isInternal = false, kbId = null }) {
        const text = cleanMessage(body);
        if (!text || !validId(conversationId)) return null;
        const count = await q('SELECT COUNT(*)::INT AS total FROM portal_support_messages WHERE conversation_id = $1', [conversationId]);
        if (num(count.rows[0].total) >= MAX_MESSAGES_PER_CONVERSATION) return null;
        const now = new Date();
        const inserted = await q(
            `INSERT INTO portal_support_messages (conversation_id, sender_type, sender_name, body, is_internal, kb_id, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
            [conversationId, senderType, senderName, text, Boolean(isInternal), kbId, now]
        );
        const message = messageRow(inserted.rows[0]);
        if (!isInternal) {
            // last_message_id lets a poll tell "nothing new" from the conversation row alone (GREATEST: two writers never lower it).
            // The first student message becomes the subject of a chat that has none yet.
            const fromPerson = senderType === 'student' || senderType === 'guest';
            await q(
                `UPDATE portal_support_conversations SET last_message_at = $2, last_message_id = GREATEST(last_message_id, $3)
                 ${fromPerson ? ", subject = CASE WHEN subject = '' THEN $4 ELSE subject END" : ''} WHERE id = $1`,
                fromPerson ? [conversationId, now, message.id, text.slice(0, 120)] : [conversationId, now, message.id]
            );
        }
        return message;
    }

    // `latest` = the NEWEST `limit` messages (still returned oldest first). Without it a long chat would give its first messages and hide the ones that matter now.
    async function listMessages(conversationId, { after = 0, includeInternal = false, limit = 100, latest = false } = {}) {
        if (!validId(conversationId)) return [];
        const where = `conversation_id = $1 AND id > $2 ${includeInternal ? '' : 'AND is_internal = FALSE'}`;
        const count = Math.max(1, Math.min(Math.floor(Number(limit)) || 100, MAX_MESSAGES_PER_CONVERSATION));
        const params = [conversationId, Math.max(0, Number(after) || 0)];
        const rows = await q(latest
            ? `SELECT * FROM (SELECT * FROM portal_support_messages WHERE ${where} ORDER BY id DESC LIMIT ${count}) newest ORDER BY id ASC`
            : `SELECT * FROM portal_support_messages WHERE ${where} ORDER BY id ASC LIMIT ${count}`, params);
        return rows.rows.map(messageRow);
    }

    // The light poll the student widget uses (GET /api/support/poll); the rules are pollFromRows() in lib/support-chat-rules.js.
    async function pollChanges(owner, state = {}) {
        const who = ownerWhere(owner);
        if (!who) return pollFromRows([], state, listMessages);
        const docs = await q(`SELECT * FROM portal_support_conversations WHERE ${who.sql} ORDER BY id DESC LIMIT 5`, who.params);
        return pollFromRows(docs.rows.map(conversationRow), state, listMessages);
    }

    async function hasPublicStaffReply(conversationId) {
        if (!validId(conversationId)) return false;
        const found = await q("SELECT 1 AS found FROM portal_support_messages WHERE conversation_id = $1 AND sender_type = 'staff' AND is_internal = FALSE LIMIT 1", [conversationId]);
        return found.rows.length > 0;
    }

    async function setStatus(id, status, extra = {}) {
        if (!STATUSES.includes(status)) throw new TypeError('Unknown conversation status.');
        if (!validId(id)) return null;
        const now = new Date();
        const params = [id, status, status === 'closed' ? now : null];
        const sets = ['status = $2', 'closed_at = $3'];
        if (extra.assignTo !== undefined) { params.push(extra.assignTo ?? null); sets.push(`assigned_staff = $${params.length}`); } // null = nobody owns the chat any more; left out = unchanged
        if (extra.firstResponse === true) { params.push(now); sets.push(`first_response_at = COALESCE(first_response_at, $${params.length})`); }
        if (extra.priority != null) { params.push(Number(extra.priority)); sets.push(`priority = $${params.length}`); }
        const result = await q(`UPDATE portal_support_conversations SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, params);
        return conversationRow(result.rows[0]);
    }

    async function assign(id, staffKey) {
        if (!validId(id)) return false;
        const result = await q('UPDATE portal_support_conversations SET assigned_staff = $2 WHERE id = $1', [id, staffKey || null]);
        return result.rowCount === 1;
    }

    async function releaseStaffAssignments(staffId, displayName = null, username = null) {
        if (!Number.isSafeInteger(Number(staffId)) || Number(staffId) < 1) return 0;
        const keys = [`staff:${Number(staffId)}`];
        if (displayName) keys.push(String(displayName));
        if (username && !keys.includes(String(username))) keys.push(String(username));
        const result = await q(
            `UPDATE portal_support_conversations SET assigned_staff = NULL
             WHERE assigned_staff IN (${placeholders(keys, 1)})`, keys
        );
        return result.rowCount || 0;
    }

    // `reset` = the bot answered (or the person said thanks): the count of answers it could not give IN A ROW starts again from zero.
    async function noteUnmatched(id, { reset = false } = {}) {
        if (!validId(id)) return 0;
        if (reset) {
            await q('UPDATE portal_support_conversations SET unmatched_count = 0 WHERE id = $1 AND unmatched_count > 0', [id]);
            return 0;
        }
        const result = await q('UPDATE portal_support_conversations SET unmatched_count = LEAST(unmatched_count + 1, 100) WHERE id = $1 RETURNING unmatched_count', [id]);
        return num(result.rows[0]?.unmatched_count) || 0;
    }

    // The bot answered (or the person said thanks): the "could not answer" count starts again from zero.
    async function resetUnmatched(id) {
        if (!validId(id)) return false;
        return (await q('UPDATE portal_support_conversations SET unmatched_count = 0 WHERE id = $1', [id])).rowCount === 1;
    }

    async function recordMiss(question) {
        const text = normalizeText(question).slice(0, 200);
        if (text.length < 3) return;
        await q(
            `INSERT INTO portal_support_misses (question, times, last_seen) VALUES ($1, 1, $2)
             ON CONFLICT (question) DO UPDATE SET times = portal_support_misses.times + 1, last_seen = EXCLUDED.last_seen`,
            [text, new Date()]
        );
        // Only the newest 300 questions are kept.
        const extra = await q('SELECT question FROM portal_support_misses ORDER BY last_seen DESC, question LIMIT 100 OFFSET 300');
        if (extra.rows.length) {
            const old = extra.rows.map(row => row.question);
            await q(`DELETE FROM portal_support_misses WHERE question IN (${placeholders(old, 1)})`, old);
        }
    }

    function inboxConditions({ filter = 'all', staffKey = null, staffName = null, staffUsername = null, search = '' } = {}) {
        const where = [];
        const params = [];
        if (filter === 'all') where.push("status IN ('waiting_staff', 'open', 'escalated')");
        else if (filter === 'mine') {
            const assigned = [];
            if (staffKey) { params.push(staffKey); assigned.push(`assigned_staff = $${params.length}`); }
            if (staffName) { params.push(staffName); assigned.push(`assigned_staff = $${params.length}`); }
            if (staffUsername && staffUsername !== staffKey && staffUsername !== staffName) { params.push(staffUsername); assigned.push(`assigned_staff = $${params.length}`); }
            if (!assigned.length) return null;
            where.push(`(${assigned.join(' OR ')})`, "status <> 'closed'");
        } else if (filter === 'unassigned') where.push("(assigned_staff IS NULL OR assigned_staff = '')", "status IN ('waiting_staff', 'open')");
        else if (['waiting_staff', 'waiting_student', 'escalated', 'bot', 'closed'].includes(filter)) { params.push(filter); where.push(`status = $${params.length}`); }
        else return null;
        const term = String(search).slice(0, 60).toLowerCase();
        if (term) {
            params.push(term);
            const at = `$${params.length}`;
            where.push(`(POSITION(${at} IN LOWER(subject)) > 0 OR POSITION(${at} IN LOWER(COALESCE(student_username, ''))) > 0 OR POSITION(${at} IN LOWER(COALESCE(contact_email, ''))) > 0)`);
        }
        return { where: where.join(' AND '), params };
    }

    async function listInbox({ filter = 'all', staffKey = null, staffName = null, staffUsername = null, search = '', limit = 100, offset = 0 } = {}) {
        const condition = inboxConditions({ filter, staffKey, staffName, staffUsername, search });
        if (!condition) return [];
        const params = [...condition.params];
        const safeLimit = Math.max(1, Math.min(Math.floor(Number(limit)) || 100, 100));
        const safeOffset = Math.max(0, Math.floor(Number(offset)) || 0);
        params.push(safeLimit, safeOffset);
        const limitAt = params.length - 1, offsetAt = params.length;
        const pool = getPool();
        // Waiting time reduces starvation: add one priority point per 30 minutes, capped at 50.
        // The dialect-specific age expression keeps PostgreSQL and MySQL/MariaDB behavior identical.
        const ageMinutes = pool.custom
            ? 'TIMESTAMPDIFF(MINUTE, conversation.last_message_at, CURRENT_TIMESTAMP)'
            : 'EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - conversation.last_message_at)) / 60';
        const orderBy = filter === 'closed'
            ? 'conversation.last_message_at DESC, conversation.priority DESC'
            : `(conversation.priority + LEAST(FLOOR((${ageMinutes}) / 30), 50)) DESC, conversation.last_message_at ASC`;
        const result = await q(
            `SELECT conversation.*, (SELECT message.body FROM portal_support_messages AS message
                                     WHERE message.conversation_id = conversation.id AND message.is_internal = FALSE ORDER BY message.id DESC LIMIT 1) AS last_body
             FROM portal_support_conversations AS conversation WHERE ${condition.where}
             ORDER BY ${orderBy}
             LIMIT $${limitAt} OFFSET $${offsetAt}`,
            params
        );
        return result.rows.map(row => {
            const doc = conversationRow(row);
            return {
                id: doc.id, student_username: doc.student_username, is_guest: doc.guest_key != null, contact_email: doc.contact_email,
                category: doc.category, subject: doc.subject, status: doc.status, priority: doc.priority, assigned_staff: doc.assigned_staff,
                last_message_at: doc.last_message_at, created_at: doc.created_at, support_rating: doc.support_rating?.score ?? null,
                last_message: row.last_body == null ? null : String(row.last_body).slice(0, 140)
            };
        });
    }

    async function countInbox({ filter = 'all', staffKey = null, staffName = null, staffUsername = null, search = '' } = {}) {
        const condition = inboxConditions({ filter, staffKey, staffName, staffUsername, search });
        if (!condition) return 0;
        const result = await q(`SELECT COUNT(*)::INT AS total FROM portal_support_conversations WHERE ${condition.where}`, condition.params);
        return num(result.rows[0]?.total) || 0;
    }

    async function listInboxPage({ filter = 'all', staffKey = null, staffName = null, staffUsername = null, search = '', page = 1, pageSize = 25 } = {}) {
        const safePageSize = Math.max(1, Math.min(Math.floor(Number(pageSize)) || 25, 100));
        const total = await countInbox({ filter, staffKey, staffName, staffUsername, search });
        const pageCount = Math.max(1, Math.ceil(total / safePageSize));
        const currentPage = Math.max(1, Math.min(Math.floor(Number(page)) || 1, pageCount));
        const rows = await listInbox({ filter, staffKey, staffName, staffUsername, search, limit: safePageSize, offset: (currentPage - 1) * safePageSize });
        return { rows, total, page: currentPage, pageSize: safePageSize, pageCount };
    }

    async function getStats() {
        const since = new Date(Date.now() - 7 * DAY_MS);
        const [counts, oldest, response, kbTotals, misses, handoffs, ratings] = await Promise.all([
            q(`SELECT COUNT(*) FILTER (WHERE status IN ('waiting_staff', 'open', 'escalated'))::INT AS active,
                      COUNT(*) FILTER (WHERE status = 'waiting_staff')::INT AS waiting,
                      COUNT(*) FILTER (WHERE status = 'escalated')::INT AS escalated,
                      COUNT(*) FILTER (WHERE status = 'bot' AND last_message_at > $2)::INT AS with_bot,
                      COUNT(*) FILTER (WHERE status IN ('waiting_staff', 'open') AND assigned_staff IS NULL)::INT AS unassigned,
                      COUNT(*) FILTER (WHERE created_at > $1)::INT AS opened_7d,
                      COUNT(*) FILTER (WHERE closed_at > $1)::INT AS closed_7d,
                      COUNT(*) FILTER (WHERE created_at > $1 AND status IN ('bot', 'closed') AND first_response_at IS NULL)::INT AS bot_only_7d,
                      COUNT(*) FILTER (WHERE student_username IS NULL AND status <> 'closed')::INT AS open_guests
               FROM portal_support_conversations`, [since, new Date(Date.now() - 30 * 60 * 1000)]),
            q("SELECT last_message_at FROM portal_support_conversations WHERE status = 'waiting_staff' ORDER BY last_message_at ASC LIMIT 1"),
            q('SELECT AVG(EXTRACT(EPOCH FROM (first_response_at - created_at))) AS average_seconds FROM portal_support_conversations WHERE first_response_at > $1', [since]),
            q('SELECT COALESCE(SUM(helpful), 0)::INT AS helpful, COALESCE(SUM(unhelpful), 0)::INT AS unhelpful FROM portal_support_kb'),
            q('SELECT question, times FROM portal_support_misses ORDER BY times DESC, last_seen DESC LIMIT 8'),
            q("SELECT COUNT(*)::INT AS total FROM portal_support_handoffs WHERE status = 'open'"),
            q('SELECT AVG(support_rating_score) AS average_score, COUNT(support_rating_score)::INT AS rated_total FROM portal_support_conversations WHERE support_rating_score BETWEEN 1 AND 5')
        ]);
        const n = counts.rows[0] || {};
        const waitingSince = oldest.rows[0] ? when(oldest.rows[0].last_message_at) : null;
        const average = response.rows[0]?.average_seconds;
        const score = ratings.rows[0]?.average_score;
        const field = name => num(n[name]) || 0;
        return {
            active: field('active'), waiting: field('waiting'), escalated: field('escalated'), with_bot: field('with_bot'),
            unassigned: field('unassigned'), opened_7d: field('opened_7d'), closed_7d: field('closed_7d'), bot_only_7d: field('bot_only_7d'),
            oldest_wait_s: waitingSince ? Math.max(0, Math.round((Date.now() - waitingSince.getTime()) / 1000)) : 0,
            avg_first_response_s: average == null ? 0 : Math.round(Number(average) || 0),
            open_guests: field('open_guests'),
            helpful: num(kbTotals.rows[0]?.helpful) || 0,
            unhelpful: num(kbTotals.rows[0]?.unhelpful) || 0,
            support_rating_average: score == null ? null : Number(score),
            support_rating_count: num(ratings.rows[0]?.rated_total) || 0,
            misses: misses.rows.map(row => ({ question: row.question, times: num(row.times) })),
            openHandoffs: num(handoffs.rows[0]?.total) || 0
        };
    }

    async function getStaffPerformanceStats({ days = 30 } = {}) {
        const since = new Date(Date.now() - Math.max(1, Math.min(365, Number(days) || 30)) * DAY_MS);
        const result = await q(
            `SELECT assigned_staff,
                    COUNT(*)::INT AS assigned_total,
                    COUNT(*) FILTER (WHERE status = 'closed' AND closed_at > $1)::INT AS closed_total,
                    COUNT(first_response_at)::INT AS replied_total,
                    AVG(EXTRACT(EPOCH FROM (first_response_at - created_at))) AS avg_first_response_s,
                    AVG(support_rating_score) FILTER (WHERE support_rating_score BETWEEN 1 AND 5) AS average_rating,
                    COUNT(support_rating_score) FILTER (WHERE support_rating_score BETWEEN 1 AND 5)::INT AS rated_total
             FROM portal_support_conversations
             WHERE assigned_staff IS NOT NULL AND assigned_staff <> '' AND created_at > $1
             GROUP BY assigned_staff
             ORDER BY closed_total DESC, assigned_total DESC
             LIMIT 50`, [since]
        );
        return result.rows.map(row => ({
            assigned_staff: String(row.assigned_staff),
            assigned_total: num(row.assigned_total) || 0,
            closed_total: num(row.closed_total) || 0,
            replied_total: num(row.replied_total) || 0,
            avg_first_response_s: row.avg_first_response_s == null ? null : Math.round(Number(row.avg_first_response_s) || 0),
            average_rating: row.average_rating == null ? null : Number(row.average_rating),
            rated_total: num(row.rated_total) || 0
        }));
    }

    async function countOpenAdminHandoffs() {
        const result = await q("SELECT COUNT(*)::INT AS total FROM portal_support_handoffs WHERE status = 'open' AND kind IN ('support_to_admin', 'student_to_support')");
        return num(result.rows[0].total) || 0;
    }

    // Removes chat data that passed its retention limit (lib/retention.js). Called daily by the cron job and on demand by an admin.
    // Returns how many rows were removed from each table. (MongoDB does part of this with TTL indexes; here the clean-up does all of it.)
    async function purgeOld(policy = getRetentionPolicy()) {
        const ago = days => new Date(Date.now() - days * DAY_MS);
        const out = { conversations: 0, messages: 0, handoffs: 0, botMisses: 0 };
        const old = await q(
            `SELECT id FROM portal_support_conversations
             WHERE (status = 'closed' AND closed_at < $1)
                OR (status = 'closed' AND closed_at IS NULL AND last_message_at < $1)
                OR (status = 'bot' AND last_message_at < $2)
                OR (status IN ('waiting_staff', 'open', 'waiting_student', 'escalated') AND last_message_at < $3)
             ORDER BY id LIMIT 2000`,
            [ago(policy.supportClosedDays), ago(policy.supportBotOnlyDays), ago(policy.supportStaleDays)]
        );
        for (const ids of chunks(old.rows.map(row => num(row.id)))) {
            out.messages += (await q(`DELETE FROM portal_support_messages WHERE conversation_id IN (${placeholders(ids, 1)})`, ids)).rowCount || 0;
            // The escalations of a removed chat stay, without the chat (the table's foreign key sets conversation_id to NULL).
            out.conversations += (await q(`DELETE FROM portal_support_conversations WHERE id IN (${placeholders(ids, 1)})`, ids)).rowCount || 0;
        }
        out.messages += (await q('DELETE FROM portal_support_messages WHERE created_at < $1', [ago(policy.supportHardCapDays)])).rowCount || 0;
        const finishedBefore = ago(policy.supportHandoffDays);
        out.handoffs = (await q(
            "DELETE FROM portal_support_handoffs WHERE status IN ('answered', 'closed') AND (resolved_at < $1 OR (resolved_at IS NULL AND created_at < $1))", [finishedBefore]
        )).rowCount || 0;
        out.botMisses = (await q('DELETE FROM portal_support_misses WHERE last_seen < $1', [ago(policy.supportMissDays)])).rowCount || 0;
        await q('DELETE FROM portal_support_spam WHERE expires_at < $1', [new Date()]);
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
        const out = { conversations: 0, messages: 0, handoffs: 0 };
        if (scope === 'finished' || scope === 'all') {
            const closedOnly = scope === 'finished' ? " WHERE status = 'closed'" : '';
            out.messages = (await q(`DELETE FROM portal_support_messages WHERE conversation_id IN (SELECT id FROM portal_support_conversations${closedOnly})`)).rowCount || 0;
            out.conversations = (await q(`DELETE FROM portal_support_conversations${closedOnly}`)).rowCount || 0;
        } else if (scope === 'handoffs' || scope === 'all-handoffs') {
            out.handoffs = (await q(`DELETE FROM portal_support_handoffs${scope === 'handoffs' ? " WHERE status IN ('answered', 'closed')" : ''}`)).rowCount || 0;
        } else {
            throw new TypeError('Unknown clear scope.');
        }
        return out;
    }

    // Size of the chat tables, for Admin > Data & storage. There is no separate free-plan limit: the chat shares the database it is stored in.
    async function getStorageReport() {
        const size = await q('/*mysql:support-chat-size*/ SELECT COALESCE(SUM(pg_total_relation_size(c.oid)), 0)::BIGINT AS bytes FROM pg_class AS c JOIN pg_namespace AS n ON n.oid = c.relnamespace '
            + "WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname LIKE 'portal_support_%'");
        const counts = await q(`SELECT (SELECT COUNT(*) FROM portal_support_conversations) AS conversations, (SELECT COUNT(*) FROM portal_support_messages) AS messages,
                                       (SELECT COUNT(*) FROM portal_support_handoffs) AS handoffs, (SELECT COUNT(*) FROM portal_support_misses) AS misses`);
        const row = counts.rows[0] || {};
        return {
            usedBytes: Number(size.rows[0]?.bytes) || 0, limitBytes: null,
            counts: { conversations: num(row.conversations) || 0, messages: num(row.messages) || 0, handoffs: num(row.handoffs) || 0, misses: num(row.misses) || 0 }
        };
    }

    // ---------- spam guard (rules: lib/spam-guard.js, state: one small row per person, removed after 24 hours by the clean-up) ----------
    async function checkSpam(ownerKey, text, { isStudent = false } = {}) {
        const key = String(ownerKey).slice(0, 250);
        const now = Date.now();
        const found = await q('SELECT state_json FROM portal_support_spam WHERE owner_key = $1', [key]);
        let state = null;
        try { state = found.rows[0] ? JSON.parse(found.rows[0].state_json) : null; } catch { state = null; }
        const verdict = evaluateSpam({ state, text, now, isStudent });
        await q(
            `INSERT INTO portal_support_spam (owner_key, state_json, expires_at) VALUES ($1, $2, $3)
             ON CONFLICT (owner_key) DO UPDATE SET state_json = EXCLUDED.state_json, expires_at = EXCLUDED.expires_at`,
            [key, JSON.stringify(verdict.state), new Date(now + 24 * 3600 * 1000)]
        );
        return verdict;
    }

    // ---------- bot knowledge base & canned replies ----------
    async function listKb({ onlyEnabled = false } = {}) {
        return (await q(`SELECT * FROM portal_support_kb ${onlyEnabled ? 'WHERE enabled = TRUE' : ''} ORDER BY LOWER(title), id`)).rows.map(kbRow);
    }
    async function saveKb({ id = null, title, keywords, answer, linkUrl = null, enabled = true }) {
        const link = linkUrl && /^(\/[^\s/][^\s]*|https:\/\/[^\s]+)$/.test(linkUrl) ? linkUrl : null;
        if (id) {
            if (!validId(id)) return false;
            const result = await q('UPDATE portal_support_kb SET title = $2, keywords = $3, answer = $4, link_url = $5, enabled = $6, updated_at = $7 WHERE id = $1',
                [id, title, keywords, answer, link, Boolean(enabled), new Date()]);
            return result.rowCount === 1;
        }
        await q('INSERT INTO portal_support_kb (title, keywords, answer, link_url, enabled, updated_at) VALUES ($1, $2, $3, $4, $5, $6)',
            [title, keywords, answer, link, Boolean(enabled), new Date()]);
        return true;
    }
    async function deleteKb(id) {
        if (!validId(id)) return false;
        return (await q('DELETE FROM portal_support_kb WHERE id = $1', [id])).rowCount === 1;
    }
    async function bumpKb(id, field) {
        if (!['hits', 'helpful', 'unhelpful'].includes(field) || !validId(id)) return;
        await q(`UPDATE portal_support_kb SET ${field} = ${field} + 1 WHERE id = $1`, [id]);
    }
    async function rateMessage(conversationId, messageId, value) {
        if (!validId(conversationId) || !validId(messageId)) return false;
        // `helpful IS NULL`: an answer is rated once, so two quick taps (or two tabs) can never count twice in the knowledge base.
        const result = await q("UPDATE portal_support_messages SET helpful = $3 WHERE id = $1 AND conversation_id = $2 AND sender_type = 'bot' AND helpful IS NULL RETURNING kb_id",
            [messageId, conversationId, value > 0 ? 1 : -1]);
        if (!result.rows[0]) return false;
        await bumpKb(num(result.rows[0].kb_id), value > 0 ? 'helpful' : 'unhelpful');
        return true;
    }
    async function rateSupportConversation(conversationId, owner, score) {
        if (!validId(conversationId) || !Number.isInteger(score) || score < 1 || score > 5) return false;
        const who = ownerWhere(owner, 2);
        if (!who) return false;
        const conversation = await q(`SELECT id FROM portal_support_conversations WHERE id = $1 AND status = 'closed' AND ${who.sql}`, [conversationId, ...who.params]);
        if (!conversation.rows.length) return false;
        if (!await hasPublicStaffReply(conversationId)) return false;
        const result = await q(
            `UPDATE portal_support_conversations SET support_rating_score = $${who.params.length + 2}, support_rating_at = $${who.params.length + 3}
             WHERE id = $1 AND status = 'closed' AND support_rating_score IS NULL AND ${who.sql}`,
            [conversationId, ...who.params, score, new Date()]
        );
        return result.rowCount === 1;
    }
    async function listCanned() {
        return (await q('SELECT * FROM portal_support_canned ORDER BY LOWER(title), id')).rows.map(cannedRow);
    }
    async function saveCanned({ id = null, title, body }) {
        if (id) {
            if (!validId(id)) return false;
            return (await q('UPDATE portal_support_canned SET title = $2, body = $3 WHERE id = $1', [id, title, body])).rowCount === 1;
        }
        await q('INSERT INTO portal_support_canned (title, body) VALUES ($1, $2)', [title, body]);
        return true;
    }
    async function deleteCanned(id) {
        if (!validId(id)) return false;
        return (await q('DELETE FROM portal_support_canned WHERE id = $1', [id])).rowCount === 1;
    }

    // ---------- escalation to admin ----------
    async function createHandoff({ conversationId, title, body, createdBy }) {
        await ready();
        const conversationIdValue = validId(Number(conversationId)) ? Number(conversationId) : null;
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            if (conversationIdValue != null) {
                // Serialize simultaneous escalations for the same chat, on PostgreSQL and MySQL alike.
                await client.query('SELECT id FROM portal_support_conversations WHERE id = $1 FOR UPDATE', [conversationIdValue]);
                const existing = (await client.query(
                    "SELECT id FROM portal_support_handoffs WHERE kind = 'support_to_admin' AND conversation_id = $1 AND status = 'open' ORDER BY id LIMIT 1",
                    [conversationIdValue]
                )).rows[0];
                if (existing) {
                    await client.query('COMMIT');
                    return num(existing.id);
                }
            }
            const result = await client.query(
                `INSERT INTO portal_support_handoffs (kind, status, title, body, conversation_id, created_by, created_at)
                 VALUES ('support_to_admin', 'open', $1, $2, $3, $4, $5) RETURNING id`,
                [String(title).slice(0, 160), String(body).slice(0, 1000), conversationIdValue, createdBy, new Date()]
            );
            await client.query('COMMIT');
            return num(result.rows[0].id);
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }
    async function createStudentEscalation({ conversation, reason }) {
        if (!conversation || !Number.isSafeInteger(Number(conversation.id))) return null;
        const conversationId = Number(conversation.id);
        const findOpen = async () => (await q("SELECT id FROM portal_support_handoffs WHERE kind = 'student_to_support' AND conversation_id = $1 AND status = 'open' ORDER BY id LIMIT 1", [conversationId])).rows[0];
        const existing = await findOpen();
        if (existing) return num(existing.id);
        const body = String(reason || conversation.subject || 'Student requested support.').trim().slice(0, 1000);
        try {
            const result = await q(
                `INSERT INTO portal_support_handoffs (kind, status, title, body, escalation_reason, conversation_id, student_username, contact_email, category, created_by, created_at)
                 VALUES ('student_to_support', 'open', $1, $2, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
                [String(conversation.subject || body || 'Student support request').slice(0, 160), body, conversationId, conversation.student_username || null,
                    conversation.contact_email || null, conversation.category || 'other', conversation.student_username || conversation.contact_email || 'Guest', new Date()]
            );
            return num(result.rows[0].id);
        } catch (error) {
            // A second request for the same chat arrived at the same moment: the one open escalation per chat is kept (unique index).
            if (!['23505', 'ER_DUP_ENTRY', '1062'].includes(String(error.code))) throw error;
            const duplicate = await findOpen();
            if (!duplicate) throw error;
            return num(duplicate.id);
        }
    }
    // `id` reads that one request whatever its status or age (the list below shows only the newest 100).
    async function getHandoff(id) {
        if (!validId(id)) return null;
        return (await listHandoffs('all', { id })).find(row => row.id === id) || null;
    }
    async function listHandoffs(status = 'open', { id = null } = {}) {
        const one = validId(id);
        const result = await q(
            `SELECT handoff.*, chat.student_username AS chat_student, chat.guest_key AS chat_guest, chat.contact_email AS chat_email,
                    chat.category AS chat_category, chat.subject AS chat_subject
             FROM portal_support_handoffs AS handoff LEFT JOIN portal_support_conversations AS chat ON chat.id = handoff.conversation_id
             ${one ? 'WHERE handoff.id = $1' : status === 'all' ? '' : 'WHERE handoff.status = $1'} ORDER BY handoff.created_at DESC, handoff.id DESC LIMIT 100`,
            one ? [id] : status === 'all' ? [] : [status]
        );
        const ids = result.rows.map(row => num(row.id));
        const replies = new Map();
        if (ids.length) {
            const list = await q(`SELECT * FROM portal_support_handoff_messages WHERE handoff_id IN (${placeholders(ids, 1)}) ORDER BY id`, ids);
            for (const reply of list.rows) {
                const key = num(reply.handoff_id);
                if (!replies.has(key)) replies.set(key, []);
                replies.get(key).push({ sender: reply.sender, role: reply.role, body: reply.body, created_at: when(reply.created_at) });
            }
        }
        return result.rows.map(row => {
            const doc = handoffRow(row);
            const messages = replies.get(doc.id) || [];
            const isStudentRequest = doc.kind === 'student_to_support';
            return {
                ...doc,
                messages: [
                    { sender: doc.created_by, role: isStudentRequest ? 'student' : 'support', body: doc.body, created_at: doc.created_at },
                    ...messages,
                    ...(doc.resolution && !messages.some(message => message.body === doc.resolution)
                        ? [{ sender: doc.resolved_by || 'Admin', role: 'admin', body: doc.resolution, created_at: doc.resolved_at || doc.created_at }]
                        : [])
                ],
                student_username: doc.student_username ?? row.chat_student ?? null,
                contact_email: doc.contact_email ?? row.chat_email ?? null,
                category: doc.category ?? row.chat_category ?? null,
                subject: row.chat_subject ?? doc.title,
                is_guest: !doc.student_username && (row.chat_guest != null || Boolean(doc.contact_email))
            };
        });
    }
    async function answerStudentHandoffForConversation(conversationId, resolution, resolvedBy = 'Support') {
        if (!validId(conversationId)) return null;
        const result = await q(
            `UPDATE portal_support_handoffs
             SET status = 'answered', resolution = $2, resolved_by = $3, resolved_at = $4, updated_at = $4
             WHERE kind = 'student_to_support' AND conversation_id = $1 AND status = 'open'
             RETURNING id, conversation_id, title, created_by`,
            [conversationId, String(resolution).trim().slice(0, 1000), String(resolvedBy).slice(0, 120), new Date()]
        );
        const doc = result.rows[0];
        return doc ? { id: num(doc.id), conversation_id: num(doc.conversation_id) ?? null, title: doc.title, created_by: doc.created_by } : null;
    }

    async function closeStudentHandoffForConversation(conversationId, resolution = 'Closed with the conversation.', resolvedBy = 'Support') {
        if (!validId(conversationId)) return null;
        const result = await q(
            `UPDATE portal_support_handoffs
             SET status = 'closed', resolution = $2, resolved_by = $3, resolved_at = $4, updated_at = $4
             WHERE kind = 'student_to_support' AND conversation_id = $1 AND status = 'open'
             RETURNING id, conversation_id, title, created_by`,
            [conversationId, String(resolution).trim().slice(0, 1000), String(resolvedBy).slice(0, 120), new Date()]
        );
        const doc = result.rows[0];
        return doc ? { id: num(doc.id), conversation_id: num(doc.conversation_id) ?? null, title: doc.title, created_by: doc.created_by } : null;
    }

    async function closeHandoff(id, resolution = 'Closed by the support team.', resolvedBy = 'Support') {
        if (!validId(id)) return null;
        const result = await q(
            `UPDATE portal_support_handoffs SET status = 'closed', resolution = $2, resolved_by = $3, resolved_at = $4, updated_at = $4
             WHERE id = $1 AND status = 'open' RETURNING id, conversation_id, title, created_by`,
            [id, String(resolution).slice(0, 1000), String(resolvedBy).slice(0, 120), new Date()]
        );
        const doc = result.rows[0];
        return doc ? { id: num(doc.id), conversation_id: num(doc.conversation_id) ?? null, title: doc.title, created_by: doc.created_by } : null;
    }

    async function addHandoffMessage(id, { sender, role, body }) {
        const message = String(body ?? '').trim().slice(0, 1000);
        if (!validId(id) || !message || !['admin', 'support'].includes(role)) return false;
        const now = new Date();
        const added = await q(
            `INSERT INTO portal_support_handoff_messages (handoff_id, sender, role, body, created_at)
             SELECT $1, $2, $3, $4, $5 WHERE EXISTS (SELECT 1 FROM portal_support_handoffs WHERE id = $1 AND status = 'open')`,
            [id, String(sender).slice(0, 120), role, message, now]
        );
        if (added.rowCount !== 1) return false;
        await q('UPDATE portal_support_handoffs SET updated_at = $2 WHERE id = $1', [id, now]);
        return true;
    }
    async function resolveHandoff(id, resolution, resolvedBy) {
        if (!validId(id)) return null;
        const result = await q(
            `UPDATE portal_support_handoffs SET status = 'answered', resolution = $2, resolved_by = $3, resolved_at = $4
             WHERE id = $1 AND status = 'open' RETURNING id, conversation_id, title, created_by`,
            [id, String(resolution).slice(0, 1000), resolvedBy, new Date()]
        );
        const doc = result.rows[0];
        return doc ? { id: num(doc.id), conversation_id: num(doc.conversation_id) ?? null, title: doc.title, created_by: doc.created_by } : null;
    }

    async function reopenHandoff(id) {
        if (!validId(id)) return false;
        try {
            const result = await q(
                "UPDATE portal_support_handoffs SET status = 'open', updated_at = $2 WHERE id = $1 AND status = 'answered'",
                [id, new Date()]
            );
            return result.rowCount === 1;
        } catch (error) {
            if (error.code === '23505' || error.code === 'ER_DUP_ENTRY') return false;
            throw error;
        }
    }

    // ---------- backup: every chat as plain objects (used by /team/support/export, admin only) ----------
    // Contains student e-mails and chat text. The main database backup already holds these tables; this is a readable copy for the admin.
    async function exportAll() {
        const [conversations, messages, kb, canned, handoffs, replies] = await Promise.all([
            q('SELECT * FROM portal_support_conversations ORDER BY id'), q('SELECT * FROM portal_support_messages ORDER BY id'),
            q('SELECT * FROM portal_support_kb ORDER BY id'), q('SELECT * FROM portal_support_canned ORDER BY id'),
            q('SELECT * FROM portal_support_handoffs ORDER BY id'), q('SELECT * FROM portal_support_handoff_messages ORDER BY id')
        ]);
        const repliesOf = new Map();
        for (const reply of replies.rows) {
            const key = num(reply.handoff_id);
            if (!repliesOf.has(key)) repliesOf.set(key, []);
            repliesOf.get(key).push({ sender: reply.sender, role: reply.role, body: reply.body, created_at: when(reply.created_at) });
        }
        return {
            exported_at: new Date().toISOString(), counts: { conversations: conversations.rows.length, messages: messages.rows.length },
            conversations: conversations.rows.map(conversationRow), messages: messages.rows.map(messageRow),
            bot_answers: kb.rows.map(kbRow), saved_replies: canned.rows.map(cannedRow),
            handoffs: handoffs.rows.map(row => ({ ...handoffRow(row), messages: repliesOf.get(num(row.id)) || [] }))
        };
    }

    // A student's username was corrected by the admin: their chats and handoffs follow the new name.
    async function renameStudent(oldUsername, newUsername) {
        await q('UPDATE portal_support_conversations SET student_username = $2 WHERE student_username = $1', [oldUsername, newUsername]);
        await q('UPDATE portal_support_handoffs SET student_username = $2 WHERE student_username = $1', [oldUsername, newUsername]);
    }

    return {
        findOpenConversation, findLatestConversation, countRecentConversations, createConversation, getConversation, addMessage,
        listMessages, pollChanges, hasPublicStaffReply, setStatus, assign, releaseStaffAssignments, noteUnmatched, resetUnmatched, recordMiss, listInbox, countInbox, listInboxPage, getStats, getStaffPerformanceStats, countOpenAdminHandoffs, purgeOld, clearChats, getStorageReport, checkSpam,
        listKb, saveKb, deleteKb, rateMessage, rateSupportConversation, bumpKb, listCanned, saveCanned, deleteCanned,
        createHandoff, createStudentEscalation, listHandoffs, getHandoff, addHandoffMessage, resolveHandoff, answerStudentHandoffForConversation, closeStudentHandoffForConversation, closeHandoff, reopenHandoff, exportAll, renameStudent
    };
}
