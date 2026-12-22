import { can } from './permissions.js';
import { createSupportGroupSchema } from './support-group-schema.js';

const MAX_PAGE = 60;
const keyPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const safeCursor = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0;
const stores = new WeakMap();

export function supportGroupActor(user) {
    if (!user || user.mustChange || !can(user.role, 'support.group.use')) return null;
    const name = String(user.name || user.username || '').trim().slice(0, 120);
    if (!name) return null;
    if (user.role === 'admin') return user.id == null ? { role: 'admin', key: 'admin', name } : null;
    const id = safeCursor(user.id);
    return id ? { role: user.role, key: user.role + ':' + id, name } : null;
}

function requireActor(actor) {
    if (!actor || !can(actor.role, 'support.group.use')
        || (actor.role === 'admin' ? actor.key !== 'admin' : !new RegExp('^' + actor.role + ':[1-9]\\d*$').test(actor.key))
        || typeof actor.name !== 'string' || !actor.name.trim()) throw new TypeError('Support group access is required.');
}

export function createSupportGroupStore({ getPool, ensurePlatformSchema, ensure = createSupportGroupSchema({ getPool, ensurePlatformSchema }) }) {
    function publicMessage(row, actor) {
        return { id: Number(row.id), senderRole: row.sender_role, senderName: row.sender_name, body: row.body,
            createdAt: row.created_at, mine: row.sender_key === actor.key };
    }

    async function list(actor, { after = 0, before = 0 } = {}) {
        requireActor(actor);
        await ensure();
        const next = safeCursor(after), previous = safeCursor(before);
        const sort = next ? 'ASC' : 'DESC';
        const where = next ? 'WHERE id > $1' : previous ? 'WHERE id < $1' : '';
        const params = next ? [next] : previous ? [previous] : [];
        // Fetch one more than the page size so pagination never truncates silently.
        const { rows } = await getPool().query(
            `SELECT id, sender_key, sender_role, sender_name, body, created_at FROM portal_support_group_messages ${where} ORDER BY id ${sort} LIMIT 61`,
            params
        );
        const page = rows.slice(0, MAX_PAGE);
        if (!next) page.reverse();
        return { messages: page.map(row => publicMessage(row, actor)), hasMore: rows.length > MAX_PAGE };
    }

    async function countUnread(actor) {
        requireActor(actor);
        await ensure();
        const { rows } = await getPool().query(
            `SELECT COUNT(*) AS total FROM portal_support_group_messages
             WHERE id > COALESCE((SELECT read_through_id FROM portal_support_group_reads WHERE member_key = $1), 0)
               AND sender_key <> $1`, [actor.key]);
        return Number(rows[0]?.total || 0);
    }

    async function markRead(actor, throughId) {
        requireActor(actor);
        const through = safeCursor(throughId);
        if (!through) return;
        await ensure();
        const { rows } = await getPool().query('SELECT MAX(id) AS last_id FROM portal_support_group_messages WHERE id <= $1', [through]);
        const last = safeCursor(rows[0]?.last_id);
        if (!last) return;
        await getPool().query(
            `INSERT INTO portal_support_group_reads (member_key, read_through_id) VALUES ($1, $2)
             ON CONFLICT (member_key) DO UPDATE SET read_through_id = GREATEST(portal_support_group_reads.read_through_id, EXCLUDED.read_through_id)`,
            [actor.key, last]);
    }

    async function send(actor, { body, clientKey }) {
        requireActor(actor);
        const message = typeof body === 'string' ? body.trim() : '';
        if (!message || message.length > 2000 || (typeof clientKey !== 'string' || !keyPattern.test(clientKey))) throw new TypeError('Enter 1–2,000 characters and use a valid send key.');
        await ensure();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT read_through_id FROM portal_support_group_reads WHERE member_key = 'room-write-lock' FOR UPDATE");
            const existing = await client.query('SELECT id, sender_key, sender_role, sender_name, body, created_at FROM portal_support_group_messages WHERE sender_key = $1 AND client_key = $2', [actor.key, clientKey]);
            let row = existing.rows[0];
            if (row && row.body !== message) throw new TypeError('That send key was already used for another message. Refresh before sending.');
            if (!row) {
                const result = await client.query(
                    `INSERT INTO portal_support_group_messages (sender_key, sender_role, sender_name, body, client_key)
                     VALUES ($1, $2, $3, $4, $5)
                     RETURNING id, sender_key, sender_role, sender_name, body, created_at`,
                    [actor.key, actor.role, actor.name.slice(0,120), message, clientKey]);
                row = result.rows[0];
            }
            await client.query('COMMIT');
            return publicMessage(row, actor);
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }

    return { list, countUnread, markRead, send };
}

export function supportGroupStore(portalStore) {
    if (!stores.has(portalStore)) stores.set(portalStore, createSupportGroupStore(portalStore));
    return stores.get(portalStore);
}
