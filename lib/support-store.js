// Support team data. Two parts, one store:
//   the main database   support-team ACCOUNTS (portal_staff), settings and sessions   (the schema is lib/support-schema.js)
//   the CHAT            conversations, messages, bot knowledge base, canned replies, bot misses, handoffs, spam state
//                       kept in MongoDB (lib/support-chat-mongo.js) OR in the main database (lib/support-chat-database.js),
//                       whichever SUPPORT_CHAT_DB chooses (lib/support-chat-config.js). Both offer exactly the same functions.
//
// Kept apart from portal-store.js on purpose (that file was split into small store files and is now only the shared base).
// It receives the main store and uses its database pool for the accounts part.
import { randomBytes } from 'node:crypto';
import { hashPassword, verifyPassword } from './password-hash.js';
import { SEED_KB } from './support-chat-seed.js';
import { createSupportSchema, SUPPORT_TABLES } from './support-schema.js';
import { activePauseUntil } from './support-chat-pause.js';
import { supportChatBackend, supportChatConnection } from './support-chat-config.js';
import { createMongoChat, pollFromCollections } from './support-chat-mongo.js';
import { createDatabaseChat } from './support-chat-database.js';
import { STATUSES, CATEGORIES, normalizeText, matchKnowledgeBase, rankKnowledge, planBotReply, computePriority, cleanMessage } from './support-chat-rules.js';

export { SEED_KB, SUPPORT_TABLES, STATUSES, CATEGORIES, normalizeText, matchKnowledgeBase, rankKnowledge, planBotReply, computePriority, cleanMessage, pollFromCollections };

export const DEFAULT_STAFF_LIMIT = 5;
export const MAX_STAFF_LIMIT = 50;
export function normalizeStaffLimit(value) {
    const n = Number(value);
    if (!Number.isInteger(n)) return DEFAULT_STAFF_LIMIT;
    return Math.min(MAX_STAFF_LIMIT, Math.max(1, n));
}

export { hashPassword, verifyPassword };

// store = the main store. options.env = the settings to read (default process.env); options.chat = a ready-made chat backend (tests).
export function createSupportStore(store, { env = process.env, chat } = {}) {
    const pool = () => store.getPool();
    const q = (text, params) => pool().query(text, params);
    let settingsMemo = { at: 0, value: null };

    // The accounts table lives in lib/support-schema.js; the store and the platform schema check are looked up when it runs.
    const { ensure } = createSupportSchema({ getPool: () => store.getPool(), ensurePlatformSchema: () => store.ensurePlatformSchema() });

    // The chat backend. The database backend uses the main connection unless SUPPORT_CHAT_CONNECTION names another one.
    const backend = chat || (supportChatBackend(env) === 'mongodb'
        ? createMongoChat()
        : createDatabaseChat({ getPool: () => (supportChatConnection(env) === 'main' ? store.getPool() : store.getConnectionPool(supportChatConnection(env))) }));

    const validTimeZone = value => { try { new Intl.DateTimeFormat('en', { timeZone: value }).format(); return true; } catch { return false; } };
    const normalizeSupportDays = value => [...new Set(String(value).split(',').map(Number).filter(day => Number.isInteger(day) && day >= 1 && day <= 7))].sort((a,b) => a-b).join(',') || '1,2,3,4,5';
    const validClock = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value));
    function isWithinSupportHours(settings, now = new Date()) {
        if (!settings.supportHoursEnabled) return true;
        if (!validClock(settings.supportHoursStart) || !validClock(settings.supportHoursEnd) || !validTimeZone(settings.supportHoursTimezone)) return true;
        const parts = new Intl.DateTimeFormat('en-GB', { timeZone: settings.supportHoursTimezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
        const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
        const day = ({Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6,Sun:7})[values.weekday];
        const days = settings.supportHoursDays.split(',').map(Number);
        const current = Number(values.hour) * 60 + Number(values.minute);
        const start = Number(settings.supportHoursStart.slice(0,2)) * 60 + Number(settings.supportHoursStart.slice(3));
        const end = Number(settings.supportHoursEnd.slice(0,2)) * 60 + Number(settings.supportHoursEnd.slice(3));
        return days.includes(day) && end > start && current >= start && current < end;
    }

    // ---------- settings (small, remembered for 15 s per instance) ----------
    async function getSettings() {
        if (settingsMemo.value && Date.now() - settingsMemo.at < 15000) return withPause(settingsMemo.value);
        await ensure();
        const [system, rows] = await Promise.all([
            store.getSystemSettings(),
            q(`SELECT setting_key, setting_value FROM public.portal_system_settings
               WHERE setting_key IN ('support_chat_enabled', 'support_chat_paused_until', 'support_greeting', 'support_staff_limit', 'support_hours_enabled', 'support_hours_start', 'support_hours_end', 'support_hours_timezone', 'support_hours_days', 'support_offline_message')`)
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
                    || 'Hi! I am the support assistant. Ask me a question, or press "Talk to the support team" any time to reach a person.',
                supportHoursEnabled: map.support_hours_enabled === 'true',
                supportHoursStart: /^([01]\d|2[0-3]):[0-5]\d$/.test(map.support_hours_start || '') ? map.support_hours_start : '08:00',
                supportHoursEnd: /^([01]\d|2[0-3]):[0-5]\d$/.test(map.support_hours_end || '') ? map.support_hours_end : '17:00',
                supportHoursTimezone: validTimeZone(map.support_hours_timezone || 'Asia/Colombo') ? (map.support_hours_timezone || 'Asia/Colombo') : 'Asia/Colombo',
                supportHoursDays: normalizeSupportDays(map.support_hours_days || '1,2,3,4,5'),
                supportOfflineMessage: (map.support_offline_message || 'Our support team is currently offline. Please leave your message and we will respond during support hours.').slice(0, 500)
            }
        };
        return withPause(settingsMemo.value);
    }

    // A timed pause ends by itself: the remembered copy keeps the stored end time, and every read decides again.
    function withPause(base) {
        const until = activePauseUntil(base.chatPausedUntil);
        return { ...base, chatPausedUntil: until, chatEnabled: base.chatSwitchedOff ? false : !until, supportOpen: isWithinSupportHours(base) };
    }

    async function saveSettings({ botEnabled, chatEnabled, chatPausedUntil, greeting, staffLimit, supportHoursEnabled, supportHoursStart, supportHoursEnd, supportHoursTimezone, supportHoursDays, supportOfflineMessage }, updatedBy) {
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
        if (typeof supportHoursEnabled === 'boolean') await upsert('support_hours_enabled', String(supportHoursEnabled));
        if (supportHoursStart !== undefined) {
            if (!validClock(supportHoursStart)) throw new TypeError('Support start time must use HH:MM.');
            await upsert('support_hours_start', supportHoursStart);
        }
        if (supportHoursEnd !== undefined) {
            if (!validClock(supportHoursEnd)) throw new TypeError('Support end time must use HH:MM.');
            await upsert('support_hours_end', supportHoursEnd);
        }
        if (supportHoursTimezone !== undefined) {
            if (!validTimeZone(supportHoursTimezone)) throw new TypeError('Choose a valid support timezone.');
            await upsert('support_hours_timezone', supportHoursTimezone);
        }
        if (supportHoursDays !== undefined) await upsert('support_hours_days', normalizeSupportDays(supportHoursDays));
        if (supportOfflineMessage !== undefined) await upsert('support_offline_message', String(supportOfflineMessage).trim().slice(0, 500));
        settingsMemo = { at: 0, value: null };
    }

    // ---------- staff accounts ----------
    async function releaseExpiredStaffBlocks() {
        const [settings, activeRows, expired] = await Promise.all([
            getSettings(),
            q("SELECT COUNT(*)::INT AS active FROM public.portal_staff WHERE role = 'support' AND active = TRUE AND approval = 'approved'"),
            q(`SELECT id, role FROM public.portal_staff
               WHERE approval = 'approved' AND removed_at IS NULL
                 AND blocked_permanent = FALSE AND blocked_until IS NOT NULL AND blocked_until <= NOW()
               ORDER BY blocked_until ASC, id ASC`)
        ]);
        let activeSupport = Number(activeRows.rows[0]?.active) || 0;
        for (const candidate of expired.rows) {
            // An expired block is not permission to exceed the support-account limit.
            if (candidate.role === 'support' && activeSupport >= settings.staffLimit) continue;
            const released = await q(
                `UPDATE public.portal_staff
                 SET active = TRUE, blocked_until = NULL, state_reason = NULL, state_at = NOW()
                 WHERE id = $1 AND approval = 'approved' AND removed_at IS NULL
                   AND blocked_permanent = FALSE AND blocked_until IS NOT NULL AND blocked_until <= NOW()`,
                [candidate.id]
            );
            if (candidate.role === 'support' && released.rowCount) activeSupport++;
        }
    }
    async function listStaff() {
        await ensure();
        await releaseExpiredStaffBlocks();
        return (await q(`SELECT id, username, display_name, email, role, active, approval, must_change_password, last_login_at, created_by, created_at,
                                blocked_until, blocked_permanent, removed_at, state_reason, state_by, state_at
                         FROM public.portal_staff ORDER BY (removed_at IS NOT NULL), (approval = 'pending') DESC, active DESC, LOWER(username)`)).rows;
    }
    async function listPendingStaff() {
        await ensure();
        return (await q(`SELECT id, username, display_name, email, role, active, approval, last_login_at, created_at
                         FROM public.portal_staff WHERE approval = 'pending' ORDER BY created_at ASC, id ASC`)).rows;
    }
    async function listStaffPage({ page = 1, pageSize = 25, search = '', status = 'all', sort = 'default' } = {}) {
        await ensure();
        await releaseExpiredStaffBlocks();
        const filters = ["approval <> 'pending'"];
        const params = [];
        const add = value => { params.push(value); return '
    async function findStaff(username) {
        await ensure();
        await releaseExpiredStaffBlocks();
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
        const pending = (await q("SELECT id, role FROM public.portal_staff WHERE id = $1 AND approval = 'pending'", [id])).rows[0];
        if (!pending) return null;
        if (pending.role === 'support') {
            const [settings, used] = await Promise.all([
                getSettings(),
                q("SELECT COUNT(*)::INT AS active FROM public.portal_staff WHERE role = 'support' AND active = TRUE AND approval = 'approved'")
            ]);
            if ((used.rows[0]?.active || 0) >= settings.staffLimit) return null;
        }
        const r = await q(`UPDATE public.portal_staff SET active = TRUE, approval = 'approved' WHERE id = $1 AND approval = 'pending' RETURNING username`, [id]);
        return r.rows[0] || null;
    }
    async function rejectStaff(id) {
        await ensure();
        const r = await q(`DELETE FROM public.portal_staff WHERE id = $1 AND approval = 'pending' RETURNING username`, [id]);
        return r.rows[0] || null;
    }
    // The same safety rules as setStaffState(), because the staff page calls this directly: nobody disables themselves, the last active admin stays,
    // a removed or blocked account is not brought back by a plain "enable" (that is the admin's Restore / Unblock), and the team limit holds.
    async function setStaffActive(id, active, actor = null) {
        await ensure();
        const found = (await q('SELECT id, username, display_name, role, active, approval, removed_at, blocked_permanent, blocked_until FROM public.portal_staff WHERE id = $1', [id])).rows[0];
        if (!found || found.approval !== 'approved') return false;
        if (!active) {
            if (actor && String(found.username).toLowerCase() === String(actor).toLowerCase()) return false;
            if (found.role === 'admin' && found.active) {
                const admins = (await q("SELECT COUNT(*)::INT AS c FROM public.portal_staff WHERE role = 'admin' AND active = TRUE AND removed_at IS NULL AND blocked_permanent = FALSE AND (blocked_until IS NULL OR blocked_until <= NOW())")).rows[0];
                if ((admins?.c || 0) <= 1) return false;
            }
        } else if (!found.active) {
            if (found.removed_at || found.blocked_permanent || (found.blocked_until && Date.parse(found.blocked_until) > Date.now())) return false;
            if (found.role === 'support') {
                const [settings, used] = await Promise.all([getSettings(), q("SELECT COUNT(*)::INT AS active FROM public.portal_staff WHERE role = 'support' AND active = TRUE AND approval = 'approved'")]);
                if ((used.rows[0]?.active || 0) >= settings.staffLimit) return false;
            }
        }
        const result = await q('UPDATE public.portal_staff SET active = $2, blocked_until = CASE WHEN $2 = FALSE THEN NULL ELSE blocked_until END WHERE id = $1 RETURNING username', [id, active]);
        if (result.rowCount && !active) {
            await backend.releaseStaffAssignments?.(found.id, found.display_name, found.username);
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
    async function setStaffState(id, { action, days = null, reason = '' } = {}, actor = 'admin') {
        await ensure();
        const found = (await q('SELECT id, username, display_name, role, active, approval FROM public.portal_staff WHERE id = $1', [id])).rows[0];
        if (!found) return { ok: false, reason: 'missing' };
        if (found.approval !== 'approved') return { ok: false, reason: 'approval', error: 'Pending or rejected accounts cannot be changed here.' };
        if (actor && found.username && found.username.toLowerCase() === String(actor).toLowerCase()
            && ['block', 'remove', 'disable'].includes(action)) {
            return { ok: false, reason: 'self', error: 'You cannot block, remove or disable your own account.' };
        }
        if (found.role === 'admin' && ['block', 'remove', 'disable'].includes(action)) {
            const admins = (await q("SELECT COUNT(*)::INT AS c FROM public.portal_staff WHERE role = 'admin' AND active = TRUE AND removed_at IS NULL AND blocked_permanent = FALSE AND (blocked_until IS NULL OR blocked_until <= NOW())")).rows[0];
            if ((admins?.c || 0) <= 1) return { ok: false, reason: 'last_admin', error: 'The last active admin account cannot be blocked or removed.' };
        }
        if (['unblock', 'reset'].includes(action) && found.role === 'support' && !found.active) {
            const [settings, used] = await Promise.all([
                getSettings(),
                q("SELECT COUNT(*)::INT AS active FROM public.portal_staff WHERE role = 'support' AND active = TRUE AND approval = 'approved'")
            ]);
            if ((used.rows[0]?.active || 0) >= settings.staffLimit) {
                return { ok: false, reason: 'limit', error: 'The support team is full. Increase the team limit before restoring or unblocking this account.' };
            }
        }
                if (action === 'block' && !found.active) return { ok: false, reason: 'inactive', error: 'Only an active staff account can be temporarily blocked. Enable a disabled account explicitly after review.' };
        const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 300) || null : null;
        if (action === 'block') {
            const permanent = days === null || days === undefined || days === 'permanent';
            let until = null;
            if (!permanent) {
                const parsed = Number(days);
                if (!Number.isInteger(parsed) || parsed < 1 || parsed > 3650) return { ok: false, reason: 'days' };
                until = new Date(Date.now() + parsed * 86400 * 1000).toISOString();
            }
            await q(
                `UPDATE public.portal_staff
                 SET active = FALSE, blocked_until = $2, blocked_permanent = $3, removed_at = NULL,
                     state_reason = $4, state_by = $5, state_at = NOW()
                 WHERE id = $1`,
                [id, until, permanent, cleanReason, actor]
            );
        } else if (action === 'remove') {
            await q(
                `UPDATE public.portal_staff
                 SET active = FALSE, removed_at = NOW(), state_reason = $3, state_by = $2, state_at = NOW()
                 WHERE id = $1`,
                [id, actor, cleanReason]
            );
        } else if (action === 'unblock' || action === 'reset') {
            await q(
                `UPDATE public.portal_staff
                 SET active = TRUE, blocked_until = NULL, blocked_permanent = FALSE, removed_at = NULL,
                     state_reason = NULL, state_by = $2, state_at = NOW()
                 WHERE id = $1`,
                [id, actor]
            );
        } else {
            return { ok: false, reason: 'action' };
        }
        if (['block', 'remove'].includes(action)) {
            await backend.releaseStaffAssignments?.(found.id, found.display_name, found.username);
            await q("DELETE FROM public.portal_sessions WHERE username = $1 AND session_type = 'staff'", [found.username]);
            store.clearSessionCache?.();
        }
        return { ok: true, username: found.username };
    }

    async function eraseStaff(id, actor = 'admin') {
        await ensure();
        const found = (await q('SELECT id, username, display_name, role FROM public.portal_staff WHERE id = $1', [id])).rows[0];
        if (!found) return { ok: false, reason: 'missing' };
        if (actor && found.username && found.username.toLowerCase() === String(actor).toLowerCase()) {
            return { ok: false, reason: 'self', error: 'You cannot erase your own account.' };
        }
        if (found.role === 'admin') {
            const admins = (await q("SELECT COUNT(*)::INT AS c FROM public.portal_staff WHERE role = 'admin' AND active = TRUE AND removed_at IS NULL")).rows[0];
            if ((admins?.c || 0) <= 1) return { ok: false, reason: 'last_admin', error: 'The last active admin account cannot be erased.' };
        }
        await backend.releaseStaffAssignments?.(found.id, found.display_name, found.username);
        await q("DELETE FROM public.portal_sessions WHERE username = $1 AND session_type = 'staff'", [found.username]);
        await q('DELETE FROM public.portal_staff WHERE id = $1', [id]);
        store.clearSessionCache?.();
        return { ok: true, username: found.username };
    }

    async function touchStaffLogin(id) {
        await q('UPDATE public.portal_staff SET last_login_at = NOW() WHERE id = $1', [id]);
    }


    function ownsConversation(conversation, { studentUsername, guestKey }) {
        if (!conversation) return false;
        if (conversation.student_username) return conversation.student_username === studentUsername;
        return Boolean(guestKey) && conversation.guest_key === guestKey;
    }

    return {
        ...backend,
        kind: supportChatBackend(env),
        ownsConversation, ensure, getSettings, saveSettings, listStaff, listPendingStaff, listStaffPage, findStaff, createStaff, countStaff, approveStaff, rejectStaff, setStaffActive, setStaffPassword, setStaffState, eraseStaff, touchStaffLogin
    };
}
 + params.length; };
        const term = String(search || '').trim().slice(0, 80).replace(/[\\%_]/g, '\\    async function listStaff() {
        await ensure();
        await releaseExpiredStaffBlocks();
        return (await q(`SELECT id, username, display_name, email, role, active, approval, must_change_password, last_login_at, created_by, created_at,
                                blocked_until, blocked_permanent, removed_at, state_reason, state_by, state_at
                         FROM public.portal_staff ORDER BY (removed_at IS NOT NULL), (approval = 'pending') DESC, active DESC, LOWER(username)`)).rows;
    }');
        if (term) {
            const p = add('%' + term.toLowerCase() + '%');
            filters.push(`(LOWER(username) LIKE ${p} ESCAPE '\\\\' OR LOWER(display_name) LIKE ${p} ESCAPE '\\\\' OR LOWER(role) LIKE ${p} ESCAPE '\\\\')`);
        }
        if (status === 'active') filters.push("removed_at IS NULL AND blocked_permanent = FALSE AND (blocked_until IS NULL OR blocked_until <= NOW()) AND active = TRUE");
        if (status === 'disabled') filters.push("removed_at IS NULL AND blocked_permanent = FALSE AND (blocked_until IS NULL OR blocked_until <= NOW()) AND active = FALSE");
        if (status === 'blocked') filters.push("(blocked_permanent = TRUE OR blocked_until > NOW()) AND removed_at IS NULL");
        if (status === 'removed') filters.push("removed_at IS NOT NULL");
        const where = filters.join(' AND ');
        const count = await q(`SELECT COUNT(*)::INT AS total FROM public.portal_staff WHERE ${where}`, params);
        const total = Number(count.rows[0]?.total) || 0;
        const safeSize = Math.min(100, Math.max(1, Number(pageSize) || 25));
        const pages = Math.max(1, Math.ceil(total / safeSize));
        const safePage = Math.min(pages, Math.max(1, Number(page) || 1));
        const sortSql = sort === 'name' ? 'LOWER(display_name), LOWER(username), id'
            : sort === 'recent' ? 'last_login_at DESC NULLS LAST, LOWER(username), id'
            : '(removed_at IS NOT NULL), active DESC, LOWER(username), id';
        const pageParams = [...params, safeSize, (safePage - 1) * safeSize];
        const rows = await q(`SELECT id, username, display_name, email, role, active, approval, must_change_password, last_login_at, created_by, created_at,
                                    blocked_until, blocked_permanent, removed_at, state_reason, state_by, state_at
                             FROM public.portal_staff WHERE ${where} ORDER BY ${sortSql} LIMIT ${params.length + 1} OFFSET ${params.length + 2}`, pageParams);
        const totals = await q(`SELECT
            COUNT(*) FILTER (WHERE approval <> 'pending' AND removed_at IS NULL AND blocked_permanent = FALSE AND (blocked_until IS NULL OR blocked_until <= NOW()) AND active = TRUE)::INT AS active,
            COUNT(*) FILTER (WHERE approval <> 'pending' AND removed_at IS NULL AND blocked_permanent = FALSE AND (blocked_until IS NULL OR blocked_until <= NOW()) AND active = FALSE)::INT AS disabled,
            COUNT(*) FILTER (WHERE approval <> 'pending' AND removed_at IS NULL AND (blocked_permanent = TRUE OR blocked_until > NOW()))::INT AS blocked,
            COUNT(*) FILTER (WHERE approval <> 'pending' AND removed_at IS NOT NULL)::INT AS removed,
            COUNT(*) FILTER (WHERE approval <> 'pending' AND last_login_at IS NULL)::INT AS never_signed_in,
            COUNT(*) FILTER (WHERE approval <> 'pending' AND created_at >= DATE_TRUNC('month', NOW()))::INT AS new_this_month
            FROM public.portal_staff`);
        return { rows: rows.rows, total, page: safePage, pageSize: safeSize, pages, statusCounts: totals.rows[0] || {} };
    }
    async function findStaff(username) {
        await ensure();
        await releaseExpiredStaffBlocks();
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
        const pending = (await q("SELECT id, role FROM public.portal_staff WHERE id = $1 AND approval = 'pending'", [id])).rows[0];
        if (!pending) return null;
        if (pending.role === 'support') {
            const [settings, used] = await Promise.all([
                getSettings(),
                q("SELECT COUNT(*)::INT AS active FROM public.portal_staff WHERE role = 'support' AND active = TRUE AND approval = 'approved'")
            ]);
            if ((used.rows[0]?.active || 0) >= settings.staffLimit) return null;
        }
        const r = await q(`UPDATE public.portal_staff SET active = TRUE, approval = 'approved' WHERE id = $1 AND approval = 'pending' RETURNING username`, [id]);
        return r.rows[0] || null;
    }
    async function rejectStaff(id) {
        await ensure();
        const r = await q(`DELETE FROM public.portal_staff WHERE id = $1 AND approval = 'pending' RETURNING username`, [id]);
        return r.rows[0] || null;
    }
    // The same safety rules as setStaffState(), because the staff page calls this directly: nobody disables themselves, the last active admin stays,
    // a removed or blocked account is not brought back by a plain "enable" (that is the admin's Restore / Unblock), and the team limit holds.
    async function setStaffActive(id, active, actor = null) {
        await ensure();
        const found = (await q('SELECT id, username, display_name, role, active, approval, removed_at, blocked_permanent, blocked_until FROM public.portal_staff WHERE id = $1', [id])).rows[0];
        if (!found || found.approval !== 'approved') return false;
        if (!active) {
            if (actor && String(found.username).toLowerCase() === String(actor).toLowerCase()) return false;
            if (found.role === 'admin' && found.active) {
                const admins = (await q("SELECT COUNT(*)::INT AS c FROM public.portal_staff WHERE role = 'admin' AND active = TRUE AND removed_at IS NULL AND blocked_permanent = FALSE AND (blocked_until IS NULL OR blocked_until <= NOW())")).rows[0];
                if ((admins?.c || 0) <= 1) return false;
            }
        } else if (!found.active) {
            if (found.removed_at || found.blocked_permanent || (found.blocked_until && Date.parse(found.blocked_until) > Date.now())) return false;
            if (found.role === 'support') {
                const [settings, used] = await Promise.all([getSettings(), q("SELECT COUNT(*)::INT AS active FROM public.portal_staff WHERE role = 'support' AND active = TRUE AND approval = 'approved'")]);
                if ((used.rows[0]?.active || 0) >= settings.staffLimit) return false;
            }
        }
        const result = await q('UPDATE public.portal_staff SET active = $2, blocked_until = CASE WHEN $2 = FALSE THEN NULL ELSE blocked_until END WHERE id = $1 RETURNING username', [id, active]);
        if (result.rowCount && !active) {
            await backend.releaseStaffAssignments?.(found.id, found.display_name, found.username);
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
    async function setStaffState(id, { action, days = null, reason = '' } = {}, actor = 'admin') {
        await ensure();
        const found = (await q('SELECT id, username, display_name, role, active, approval FROM public.portal_staff WHERE id = $1', [id])).rows[0];
        if (!found) return { ok: false, reason: 'missing' };
        if (found.approval !== 'approved') return { ok: false, reason: 'approval', error: 'Pending or rejected accounts cannot be changed here.' };
        if (actor && found.username && found.username.toLowerCase() === String(actor).toLowerCase()
            && ['block', 'remove', 'disable'].includes(action)) {
            return { ok: false, reason: 'self', error: 'You cannot block, remove or disable your own account.' };
        }
        if (found.role === 'admin' && ['block', 'remove', 'disable'].includes(action)) {
            const admins = (await q("SELECT COUNT(*)::INT AS c FROM public.portal_staff WHERE role = 'admin' AND active = TRUE AND removed_at IS NULL AND blocked_permanent = FALSE AND (blocked_until IS NULL OR blocked_until <= NOW())")).rows[0];
            if ((admins?.c || 0) <= 1) return { ok: false, reason: 'last_admin', error: 'The last active admin account cannot be blocked or removed.' };
        }
        if (['unblock', 'reset'].includes(action) && found.role === 'support' && !found.active) {
            const [settings, used] = await Promise.all([
                getSettings(),
                q("SELECT COUNT(*)::INT AS active FROM public.portal_staff WHERE role = 'support' AND active = TRUE AND approval = 'approved'")
            ]);
            if ((used.rows[0]?.active || 0) >= settings.staffLimit) {
                return { ok: false, reason: 'limit', error: 'The support team is full. Increase the team limit before restoring or unblocking this account.' };
            }
        }
                if (action === 'block' && !found.active) return { ok: false, reason: 'inactive', error: 'Only an active staff account can be temporarily blocked. Enable a disabled account explicitly after review.' };
        const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 300) || null : null;
        if (action === 'block') {
            const permanent = days === null || days === undefined || days === 'permanent';
            let until = null;
            if (!permanent) {
                const parsed = Number(days);
                if (!Number.isInteger(parsed) || parsed < 1 || parsed > 3650) return { ok: false, reason: 'days' };
                until = new Date(Date.now() + parsed * 86400 * 1000).toISOString();
            }
            await q(
                `UPDATE public.portal_staff
                 SET active = FALSE, blocked_until = $2, blocked_permanent = $3, removed_at = NULL,
                     state_reason = $4, state_by = $5, state_at = NOW()
                 WHERE id = $1`,
                [id, until, permanent, cleanReason, actor]
            );
        } else if (action === 'remove') {
            await q(
                `UPDATE public.portal_staff
                 SET active = FALSE, removed_at = NOW(), state_reason = $3, state_by = $2, state_at = NOW()
                 WHERE id = $1`,
                [id, actor, cleanReason]
            );
        } else if (action === 'unblock' || action === 'reset') {
            await q(
                `UPDATE public.portal_staff
                 SET active = TRUE, blocked_until = NULL, blocked_permanent = FALSE, removed_at = NULL,
                     state_reason = NULL, state_by = $2, state_at = NOW()
                 WHERE id = $1`,
                [id, actor]
            );
        } else {
            return { ok: false, reason: 'action' };
        }
        if (['block', 'remove'].includes(action)) {
            await backend.releaseStaffAssignments?.(found.id, found.display_name, found.username);
            await q("DELETE FROM public.portal_sessions WHERE username = $1 AND session_type = 'staff'", [found.username]);
            store.clearSessionCache?.();
        }
        return { ok: true, username: found.username };
    }

    async function eraseStaff(id, actor = 'admin') {
        await ensure();
        const found = (await q('SELECT id, username, display_name, role FROM public.portal_staff WHERE id = $1', [id])).rows[0];
        if (!found) return { ok: false, reason: 'missing' };
        if (actor && found.username && found.username.toLowerCase() === String(actor).toLowerCase()) {
            return { ok: false, reason: 'self', error: 'You cannot erase your own account.' };
        }
        if (found.role === 'admin') {
            const admins = (await q("SELECT COUNT(*)::INT AS c FROM public.portal_staff WHERE role = 'admin' AND active = TRUE AND removed_at IS NULL")).rows[0];
            if ((admins?.c || 0) <= 1) return { ok: false, reason: 'last_admin', error: 'The last active admin account cannot be erased.' };
        }
        await backend.releaseStaffAssignments?.(found.id, found.display_name, found.username);
        await q("DELETE FROM public.portal_sessions WHERE username = $1 AND session_type = 'staff'", [found.username]);
        await q('DELETE FROM public.portal_staff WHERE id = $1', [id]);
        store.clearSessionCache?.();
        return { ok: true, username: found.username };
    }

    async function touchStaffLogin(id) {
        await q('UPDATE public.portal_staff SET last_login_at = NOW() WHERE id = $1', [id]);
    }


    function ownsConversation(conversation, { studentUsername, guestKey }) {
        if (!conversation) return false;
        if (conversation.student_username) return conversation.student_username === studentUsername;
        return Boolean(guestKey) && conversation.guest_key === guestKey;
    }

    return {
        ...backend,
        kind: supportChatBackend(env),
        ownsConversation, ensure, getSettings, saveSettings, listStaff, findStaff, createStaff, countStaff, approveStaff, rejectStaff, setStaffActive, setStaffPassword, setStaffState, eraseStaff, touchStaffLogin
    };
}
