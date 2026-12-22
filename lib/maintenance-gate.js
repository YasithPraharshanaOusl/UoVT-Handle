// The maintenance gate: one middleware that answers 503 while the site is in maintenance (or the settings cannot be read).
// It lives in its own file so a test can drive it with fake requests (roadmap S21).
//
// Always open:  /api (the index of the API), /team/*  (staff must be able to switch maintenance off),
//               the harmless read-only calls every page script makes (language list, chat availability),
//               /status  (it must be able to say that the site is down or in maintenance),
//               /api/cron/*  (the nightly backup and clean-up must also run during maintenance; each route checks CRON_SECRET itself).
// Blocked:      every other /api route (JSON answer, never an HTML page) and every page (themed maintenance page).
import { activePauseUntil, DEFAULT_SYSTEM_PAUSE_MESSAGE } from './support-chat-pause.js';

export const MAINTENANCE_OPEN_API = new Set(['/api', '/api/', '/api/translations', '/api/support/status', '/api/support-status']); // '/api' is the index of the API: plain text from code, no database
export const MAINTENANCE_OPEN_PREFIXES = ['/team', '/translator', '/translate', '/status', '/api/cron/'];

export function isMaintenanceExempt(path) {
    if (MAINTENANCE_OPEN_API.has(path)) return true;
    return MAINTENANCE_OPEN_PREFIXES.some(prefix => (prefix.endsWith('/') ? path.startsWith(prefix) : path === prefix || path.startsWith(prefix + '/')));
}

// getSettings(): the system settings ({ maintenanceMode, maintenanceMessage, adminPausedUntil, adminPauseMessage }). renderErrorPage(status, requestId, options): HTML.
export function createMaintenanceGate({ getSettings, renderErrorPage, cacheMs = 5000, now = Date.now, log = console.error }) {
    let cached = null;
    let expiresAt = 0;
    const gate = async (req, res, next) => {
        if (isMaintenanceExempt(req.path)) return next();
        try {
            if (!cached || now() >= expiresAt) {
                cached = await getSettings();
                expiresAt = now() + cacheMs;
            }
            const devMaintenance = Boolean(cached.maintenanceMode);
            const pausedUntil = devMaintenance ? null : activePauseUntil(cached.adminPausedUntil, now());
            if (!devMaintenance && !pausedUntil) return next();
            const message = devMaintenance
                ? cached.maintenanceMessage
                : (cached.adminPauseMessage || DEFAULT_SYSTEM_PAUSE_MESSAGE);
            res.setHeader('Cache-Control', 'no-store');
            if (req.path === '/api' || req.path.startsWith('/api/')) {
                return res.status(503).json({
                    error: devMaintenance ? 'The site is in maintenance.' : message,
                    maintenance: true,
                    ...(pausedUntil ? { pausedUntil } : {})
                });
            }
            res.setHeader('Retry-After', '60');
            return res.status(503).send(renderErrorPage(503, req.id, { kind: 'maintenance', message }));
        } catch (error) {
            log('Platform availability check failed:', error);
            res.setHeader('Retry-After', '30');
            // On your own computer a database with no tables (or none set) gets its own plain page; a hosted site keeps the general one.
            const needsSetup = ['PORTAL_DATABASE_NOT_READY', 'PORTAL_DATABASE_NOT_CONFIGURED'].includes(error?.code) && !(process.env.NODE_ENV === 'production' || process.env.VERCEL);
            if (needsSetup && (req.path.startsWith('/api/') || req.path.startsWith('/team/develop/api/'))) return res.status(503).json({ error: 'The database is not set up yet. Run npm run setup:db.', code: 'API_DATABASE_NOT_READY', requestId: req.id || null });
            if (needsSetup) return res.status(503).send(renderErrorPage(503, req.id, { kind: 'setup', message: error.code === 'PORTAL_DATABASE_NOT_READY' ? 'Run  npm run setup:db  in the project folder (it builds the tables), then reload this page.' : 'No database is set. Add DB_ENGINE and DATABASE_URL (or DB_HOST and DB_NAME) to .env.local or ullms.conf, run  npm run setup:db , then restart.' }));
            // An API caller always gets JSON, also when the database cannot be reached.
            if (req.path.startsWith('/api/') || req.path.startsWith('/team/develop/api/')) return res.status(503).json({ error: 'The database is temporarily unavailable.', code: 'API_DATABASE_DOWN', requestId: req.id || null });
            return res.status(503).send(renderErrorPage(503, req.id, { kind: 'database' }));
        }
    };
    // The developer settings form calls this after saving, so the change shows at once instead of after the cache time.
    gate.clearCache = () => { cached = null; expiresAt = 0; };
    return gate;
}
