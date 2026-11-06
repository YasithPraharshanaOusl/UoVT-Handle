// Developer JSON/download API (stats, health, exports, backup, read-only SQL console).
// Every route calls developerAuth.require(..., { api: true }). Pages live in pages/team/develop.
import { deploymentInfo, toCsv } from './helpers.js';

export function registerDeveloperApi(app) {
    app.get('/team/develop/api/navigation-counts', async (req, res) => {
        try {
            if (!await app.locals.developerAuth.require(req, res, { api: true })) return;
            const messages = await app.locals.portalStore.countUnreadWorkspaceMessages('developer');
            res.setHeader('Cache-Control', 'no-store');
            return res.json({ messages });
        } catch (error) {
            app.locals.runtimeMonitor.recordError(error, { path: req.path, kind: 'developer-navigation-counts' });
            return res.status(503).json({ error: 'Workspace notifications are temporarily unavailable.' });
        }
    });

    app.get('/team/develop/api/stats', async (req, res) => {
        try {
            const store = app.locals.portalStore;
            if (!await app.locals.developerAuth.require(req, res, { api: true })) return;
            await store.initialize();
            const [stats, overview, capacity, settings] = await Promise.all([
                store.getAdminDashboardStats(),
                store.getSystemOverview(),
                store.getUserCapacity(),
                store.getSystemSettings()
            ]);
            return res.json({ ...stats, overview, capacity, settings, health: app.locals.runtimeMonitor.snapshot(), deployment: deploymentInfo() });
        } catch (error) {
            console.error('Developer dashboard statistics request failed:', error);
            return res.status(503).json({ error: 'Developer dashboard data is temporarily unavailable.' });
        }
    });

    app.get('/team/develop/api/health', async (req, res) => {
        try {
            if (!await app.locals.developerAuth.require(req, res, { api: true })) return;
            res.setHeader('Cache-Control', 'no-store');
            return res.json({ health: app.locals.runtimeMonitor.snapshot(), deployment: deploymentInfo() });
        } catch (error) {
            app.locals.runtimeMonitor.recordError(error, { path: req.path, kind: 'health-api' });
            return res.status(503).json({ error: 'Health metrics are temporarily unavailable.' });
        }
    });

    app.get('/team/develop/api/export', async (req, res) => {
        try {
            const developer = await app.locals.developerAuth.require(req, res, { api: true });
            if (!developer) return;
            const table = typeof req.query.table === 'string' ? req.query.table : 'portal_users';
            const format = req.query.format === 'csv' ? 'csv' : 'json';
            const payload = await app.locals.portalStore.exportTable(table, { limit: 10000 });
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('Content-Disposition', `attachment; filename="${table}.${format}"`);
            res.type(format === 'csv' ? 'text/csv' : 'application/json');
            await app.locals.portalStore.recordSecurityEvent({ eventType: 'developer_data_export', actor: developer, detail: `${table} exported as ${format}.` });
            return res.send(format === 'csv' ? toCsv(payload.columns, payload.rows) : JSON.stringify(payload.rows));
        } catch (error) {
            app.locals.runtimeMonitor.recordError(error, { path: req.path, kind: 'export-api' });
            return res.status(400).json({ error: String(error.message || 'Export failed.').slice(0, 240) });
        }
    });

    app.get('/team/develop/api/audit/export', async (req, res) => {
        try {
            const developer = await app.locals.developerAuth.require(req, res, { api: true });
            if (!developer) return;
            const filters = {
                actor: req.query.actor,
                eventType: req.query.eventType,
                severity: req.query.severity,
                from: req.query.from,
                to: req.query.to
            };
            const rows = await app.locals.portalStore.getSecurityEvents(500, filters);
            const format = req.query.format === 'json' ? 'json' : 'csv';
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('Content-Disposition', `attachment; filename="security-audit-${new Date().toISOString().slice(0, 10)}.${format}"`);
            res.type(format === 'json' ? 'application/json' : 'text/csv');
            await app.locals.portalStore.recordSecurityEvent({ eventType: 'developer_audit_export', actor: developer, detail: `Filtered audit exported as ${format}.` });
            const columns = ['id', 'event_type', 'severity', 'actor', 'subject', 'device_hash', 'detail', 'created_at'];
            return res.send(format === 'json' ? JSON.stringify(rows) : toCsv(columns, rows));
        } catch (error) {
            app.locals.runtimeMonitor.recordError(error, { path: req.path, kind: 'audit-export-api' });
            return res.status(400).json({ error: 'Audit export failed.' });
        }
    });

    app.get('/team/develop/api/backup', async (req, res) => {
        try {
            const developer = await app.locals.developerAuth.require(req, res, { api: true });
            if (!developer) return;
            const format = req.query.format === 'csv' ? 'csv' : 'json';
            const tables = ['portal_users', 'portal_resources', 'portal_sessions', 'portal_system_settings', 'portal_security_events'];
            const dump = {};
            for (const table of tables) dump[table] = await app.locals.portalStore.exportTable(table, { limit: 10000 });
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('Content-Disposition', `attachment; filename="uovt-backup-${new Date().toISOString().slice(0, 10)}.${format}"`);
            res.type(format === 'csv' ? 'text/csv' : 'application/json');
            await app.locals.portalStore.recordSecurityEvent({ eventType: 'developer_backup_export', actor: developer, detail: `Backup exported as ${format}.` });
            return res.send(format === 'csv'
                ? Object.entries(dump).map(([name, value]) => `# ${name}\n${toCsv(value.columns, value.rows)}`).join('\n')
                : JSON.stringify(dump));
        } catch (error) {
            app.locals.runtimeMonitor.recordError(error, { path: req.path, kind: 'backup-api' });
            return res.status(400).json({ error: String(error.message || 'Backup failed.').slice(0, 240) });
        }
    });

    app.get('/team/develop/api/schema', async (req, res) => {
        try {
            if (!await app.locals.developerAuth.require(req, res, { api: true })) return;
            await app.locals.portalStore.initialize();
            return res.json({ schema: await app.locals.portalStore.getConsoleSchema() });
        } catch (error) {
            console.error('Console schema request failed:', error);
            return res.status(503).json({ error: 'The table list is temporarily unavailable.' });
        }
    });

    app.post('/team/develop/api/query', async (req, res) => {
        const store = app.locals.portalStore;
        const developer = await app.locals.developerAuth.require(req, res, { api: true });
        if (!developer) return;
        const sql = typeof req.body?.sql === 'string' ? req.body.sql : '';
        try {
            await store.initialize();
            const result = await store.runReadOnlyQuery(sql, { limit: Number(req.body?.limit) || 200 });
            await store.recordSecurityEvent({
                eventType: 'dev_console_query', actor: developer,
                detail: `Read-only query (${result.rows.length} rows, ${result.milliseconds} ms): ${sql.replace(/\s+/g, ' ').slice(0, 160)}`
            }).catch(() => {});
            res.setHeader('Cache-Control', 'no-store');
            return res.json(result);
        } catch (error) {
            const rejected = error.code === 'PORTAL_QUERY_REJECTED';
            if (!rejected) console.warn('Console query failed:', error.code || '', error.message);
            // Database errors (typos, unknown columns, timeouts) are useful to the developer; connection details never appear in them.
            return res.status(400).json({ error: String(error.message || 'The query failed.').slice(0, 400) });
        }
    });
}
