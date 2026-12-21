// Scheduled jobs. On Vercel they are called by Vercel Cron (see vercel.json) and protected by CRON_SECRET; anywhere else lib/scheduler.js runs the same
// two functions inside the server process (no secret needed, nothing is reachable from outside).
import { SCHEDULED_BACKUP_TABLES, shouldStoreScheduledBackup, MAX_BACKUP_BYTES } from '../lib/backup-policy.js';
import { syncDueCalendars } from '../lib/special-day-calendar.js';
import { runMaintenance } from '../lib/retention.js';

/** The nightly backup. Returns { status, body } so the Vercel route and the in-process scheduler share one implementation. */
export async function runScheduledBackup(app, { actor = 'vercel-cron', path = '/api/cron/backup' } = {}) {
    try {
        const hasRedis = shouldStoreScheduledBackup();
        if (!hasRedis) {
            await app.locals.portalStore.pingDatabase();
            await app.locals.portalStore.recordSecurityEvent({ eventType: 'scheduled_backup_completed', actor, detail: 'Scheduled database health ping completed; no backup destination configured.' });
            return { status: 200, body: { ok: true, bytes: 0, stored: false, mode: 'database-ping' } };
        }
        const dump = {};
        for (const table of SCHEDULED_BACKUP_TABLES) dump[table] = await app.locals.portalStore.exportTable(table, { limit: 10000 });
        const payload = JSON.stringify({ createdAt: new Date().toISOString(), tables: dump });
        const bytes = Buffer.byteLength(payload);
        // Upstash's free plan rejects requests above 1 MB, so an oversized backup is skipped instead of failing every night.
        if (bytes > MAX_BACKUP_BYTES) {
            await app.locals.portalStore.recordSecurityEvent({ eventType: 'scheduled_backup_skipped', severity: 'warning', actor, detail: `Backup was ${bytes} bytes, above the ${MAX_BACKUP_BYTES} byte Redis limit, so it was not stored. Use Developer > Database to export instead.` });
            return { status: 200, body: { ok: true, bytes, stored: false, mode: 'too-large' } };
        }
        if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
            await app.locals.portalStore.redisCommand('SET', 'ullms:scheduled-backup:last', payload, 'EX', 604800);
        }
        await app.locals.portalStore.recordSecurityEvent({ eventType: 'scheduled_backup_completed', actor, detail: 'Scheduled database backup completed.' });
        return { status: 200, body: { ok: true, bytes, stored: Boolean(process.env.UPSTASH_REDIS_REST_URL) } };
    } catch (error) {
        app.locals.runtimeMonitor.recordError(error, { path, kind: 'scheduled-backup' });
        return { status: 503, body: { error: 'Scheduled backup failed.' } };
    }
}

/** The daily clean-up of old chat, audit and counter rows (policy: lib/retention.js). */
export async function runScheduledMaintenance(app, { trigger = 'vercel-cron', path = '/api/cron/maintenance' } = {}) {
    try {
        const report = await runMaintenance({ store: app.locals.portalStore, support: app.locals.supportStore, trigger });
        // Calendar failures are isolated from maintenance; visitors never wait on CBSL.
        let calendarSync = [];
        try { calendarSync = await syncDueCalendars(app.locals.portalStore, { actor: trigger }); }
        catch (error) { app.locals.runtimeMonitor?.recordError(error, { path, kind: 'calendar-sync' }); calendarSync = [{ status: 'failed' }]; }
        return { status: report.errors.length ? 207 : 200, body: { ok: report.errors.length === 0, deleted: report.deleted, errors: report.errors, calendarSync } };
    } catch (error) {
        app.locals.runtimeMonitor.recordError(error, { path, kind: 'scheduled-maintenance' });
        return { status: 503, body: { error: 'Scheduled maintenance failed.' } };
    }
}

export function registerCronApi(app) {
    // The secret is compared in constant time (a plain === leaks how many leading characters were right).
    const cronAllowed = req => Boolean(process.env.CRON_SECRET)
        && app.locals.security.safeEqual(String(req.headers.authorization || ''), `Bearer ${process.env.CRON_SECRET}`);
    app.get('/api/cron/backup', async (req, res) => {
        if (!cronAllowed(req)) return res.status(401).json({ error: 'Scheduled backup authorization is required.' });
        const result = await runScheduledBackup(app, { path: req.path });
        return res.status(result.status).json(result.body);
    });
    app.get('/api/cron/maintenance', async (req, res) => {
        if (!cronAllowed(req)) return res.status(401).json({ error: 'Scheduled maintenance authorization is required.' });
        const result = await runScheduledMaintenance(app, { path: req.path });
        return res.status(result.status).json(result.body);
    });
}

