// Scheduled jobs called by Vercel Cron (see vercel.json). Protected by CRON_SECRET.
import { SCHEDULED_BACKUP_TABLES, shouldStoreScheduledBackup, MAX_BACKUP_BYTES } from '../lib/backup-policy.js';
import { runMaintenance } from '../lib/retention.js';

export function registerCronApi(app) {
    // The secret is compared in constant time (a plain === leaks how many leading characters were right).
    const cronAllowed = req => Boolean(process.env.CRON_SECRET)
        && app.locals.security.safeEqual(String(req.headers.authorization || ''), `Bearer ${process.env.CRON_SECRET}`);
    app.get('/api/cron/backup', async (req, res) => {
        if (!cronAllowed(req)) return res.status(401).json({ error: 'Scheduled backup authorization is required.' });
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
            const bytes = Buffer.byteLength(payload);
            // Upstash's free plan rejects requests above 1 MB, so an oversized backup is skipped instead of failing every night.
            if (bytes > MAX_BACKUP_BYTES) {
                await app.locals.portalStore.recordSecurityEvent({ eventType: 'scheduled_backup_skipped', severity: 'warning', actor: 'vercel-cron', detail: `Backup was ${bytes} bytes, above the ${MAX_BACKUP_BYTES} byte Redis limit, so it was not stored. Use Developer > Database to export instead.` });
                return res.json({ ok: true, bytes, stored: false, mode: 'too-large' });
            }
            if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
                await app.locals.portalStore.redisCommand('SET', 'ullms:scheduled-backup:last', payload, 'EX', 604800);
            }
            await app.locals.portalStore.recordSecurityEvent({ eventType: 'scheduled_backup_completed', actor: 'vercel-cron', detail: 'Scheduled database backup completed.' });
            return res.json({ ok: true, bytes, stored: Boolean(process.env.UPSTASH_REDIS_REST_URL) });
        } catch (error) {
            app.locals.runtimeMonitor.recordError(error, { path: req.path, kind: 'scheduled-backup' });
            return res.status(503).json({ error: 'Scheduled backup failed.' });
        }
    });

    // Daily clean-up of old chat, audit and counter rows (policy: lib/retention.js).
    app.get('/api/cron/maintenance', async (req, res) => {
        if (!cronAllowed(req)) return res.status(401).json({ error: 'Scheduled maintenance authorization is required.' });
        try {
            const report = await runMaintenance({ store: app.locals.portalStore, support: app.locals.supportStore, trigger: 'vercel-cron' });
            return res.status(report.errors.length ? 207 : 200).json({ ok: report.errors.length === 0, deleted: report.deleted, errors: report.errors });
        } catch (error) {
            app.locals.runtimeMonitor.recordError(error, { path: req.path, kind: 'scheduled-maintenance' });
            return res.status(503).json({ error: 'Scheduled maintenance failed.' });
        }
    });
}
