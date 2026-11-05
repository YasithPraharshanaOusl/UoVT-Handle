// Scheduled jobs called by Vercel Cron (see vercel.json). Protected by CRON_SECRET.
import { SCHEDULED_BACKUP_TABLES, shouldStoreScheduledBackup } from '../lib/backup-policy.js';

export function registerCronApi(app) {
    app.get('/api/cron/backup', async (req, res) => {
        const supplied = req.headers.authorization === `Bearer ${process.env.CRON_SECRET}`;
        if (!process.env.CRON_SECRET || !supplied) return res.status(401).json({ error: 'Scheduled backup authorization is required.' });
        try {
            const hasRedis = shouldStoreScheduledBackup();
            if (!hasRedis) {
                await app.locals.portalStore.pingDatabase();
                await app.locals.portalStore.recordSecurityEvent({ eventType: 'scheduled_backup_completed', actor: 'vercel-cron', detail: 'Scheduled database health ping completed; no backup destination configured.' });
                return res.json({ ok: true, bytes: 0, stored: false, mode: 'database-ping' });
            }
            const dump = {};
            for (const table of SCHEDULED_BACKUP_TABLES) dump[table] = await app.locals.portalStore.exportTable(table, { limit: 10000 });
            const payload = JSON.stringify({ createdAt: new Date().toISOString(), tables: dump });
            if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
                await app.locals.portalStore.redisCommand('SET', 'uovt:scheduled-backup:last', payload, 'EX', 604800);
            }
            await app.locals.portalStore.recordSecurityEvent({ eventType: 'scheduled_backup_completed', actor: 'vercel-cron', detail: 'Scheduled database backup completed.' });
            return res.json({ ok: true, bytes: Buffer.byteLength(payload), stored: Boolean(process.env.UPSTASH_REDIS_REST_URL) });
        } catch (error) {
            app.locals.runtimeMonitor.recordError(error, { path: req.path, kind: 'scheduled-backup' });
            return res.status(503).json({ error: 'Scheduled backup failed.' });
        }
    });
}
