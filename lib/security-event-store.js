// Security audit trail: record an event (and warn Developer when it matters) and read the events.
// Moved out of portal-store.js unchanged. The store hands in what these queries share with the rest of it.

export function createSecurityEventStore({ getPool, ensurePlatformSchema, createNotification }) {
    async function recordSecurityEvent({ eventType, severity = 'info', actor = null, subject = null, deviceHash = null, detail = null }) {
        try {
            await ensurePlatformSchema();
            await getPool().query(
                `INSERT INTO portal_security_events (event_type, severity, actor, subject, device_hash, detail)
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [eventType, severity, actor, subject, deviceHash, detail ? String(detail).slice(0, 500) : null]
            );
            if (Math.random() < 0.02) {
                await getPool().query(
                    "DELETE FROM portal_security_events WHERE created_at < NOW() - INTERVAL '90 days'"
                );
            }
        } catch (error) {
            // An audit-log failure must never break a login or an admin action.
            console.error('Security event could not be recorded:', error.code || error.message);
        }
    }

    async function getSecurityEvents(limit = 100, filters = {}) {
        await ensurePlatformSchema();
        const clauses = [];
        const values = [];
        const add = (sql, value) => { values.push(value); clauses.push(sql.replace('?', '$' + values.length)); };
        if (filters.actor) {
            const actor = `%${String(filters.actor).slice(0, 100)}%`;
            values.push(actor, actor);
            clauses.push(`(COALESCE(actor, '') ILIKE $${values.length - 1} OR COALESCE(subject, '') ILIKE $${values.length})`);
        }
        if (Array.isArray(filters.eventTypes) && filters.eventTypes.length) add('event_type = ANY(?::TEXT[])', filters.eventTypes.map(String));
        if (filters.eventType) add('event_type = ?', String(filters.eventType).slice(0, 100));
        if (filters.severity) add('severity = ?', String(filters.severity));
        if (filters.from && !Number.isNaN(new Date(filters.from).getTime())) add('created_at >= ?', new Date(filters.from).toISOString());
        if (filters.to && !Number.isNaN(new Date(filters.to).getTime())) add('created_at < ?', new Date(filters.to).toISOString());
        const result = await getPool().query(
            `SELECT id, event_type, severity, actor, subject, device_hash, detail, created_at
             FROM portal_security_events ${clauses.length ? 'WHERE ' + clauses.join(' AND ') : ''}
             ORDER BY created_at DESC, id DESC LIMIT $${values.length + 1}`,
            [...values, Math.min(Math.max(Number(limit) || 100, 1), 500)]
        );
        return result.rows;
    }

    return {
        recordSecurityEvent,
        getSecurityEvents
    };
}
