import { registerTeam } from './lib/team.js';
import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import crypto from 'crypto';
import compression from 'compression';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { createPageRenderer } from './lib/page-renderer.js';
import { escapeHtml } from './lib/html.js';
import { isAdminAuthenticated as checkAdminSession } from './lib/admin-auth.js';
import { checkConfig, normalizeProcessEnv } from './lib/config.js';
import { getUiConfig } from './lib/ui-config.js';
import { createPortalStore } from './lib/portal-store.js';
import { createMailService } from './lib/mail-service.js';
import { createSecurity } from './lib/security.js';
import { createDeveloperAuth } from './lib/developer-auth.js';
import * as developerUi from './lib/developer-ui.js';
import * as adminUi from './lib/admin-ui.js';
import { createSiteContent } from './lib/site-content.js';
import { createRuntimeMonitor } from './lib/runtime-monitor.js';
import { SCHEDULED_BACKUP_TABLES, shouldStoreScheduledBackup } from './lib/backup-policy.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env.local') });
dotenv.config({ path: path.join(__dirname, '.env') });
normalizeProcessEnv(); // trims stray spaces in variable names/values
const UI_CONFIG = getUiConfig();

const IS_PRODUCTION = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
for (const warning of checkConfig()) console.warn('[config]', warning);

const app = express();
const bulkUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 }
});
app.disable('x-powered-by');
app.use(compression());
app.set('trust proxy', 1); // Vercel and most hosts put one proxy in front; req.ip is then the real visitor.
app.locals.portalStore = createPortalStore();
app.locals.appVersion = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || process.env.BUILD_ID || 'dev';
app.locals.mailService = createMailService();
app.locals.security = createSecurity(app.locals.portalStore, { mailService: app.locals.mailService });
app.locals.developerAuth = createDeveloperAuth({
    store: app.locals.portalStore,
    security: app.locals.security,
    mailService: app.locals.mailService
});
app.locals.devUi = developerUi;
app.locals.adminUi = adminUi;
app.locals.siteContent = createSiteContent({ store: app.locals.portalStore });
app.locals.runtimeMonitor = createRuntimeMonitor();
app.use(app.locals.runtimeMonitor.middleware);
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    // Report-only for now: it logs violations in the browser console without breaking any page. Tighten later.
    res.setHeader('Content-Security-Policy-Report-Only', "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    if (req.path.startsWith('/team/develop') || req.path.startsWith('/team/admin') || req.path.startsWith('/team')) {
        res.setHeader('Cache-Control', 'no-store');
    }
    next();
});
app.use(express.urlencoded({ extended: true, limit: '100kb' }));
app.use(express.json({ limit: '100kb' }));
app.use(app.locals.security.sameOriginGuard);
app.use((req, res, next) => {
    const send = res.send.bind(res);
    res.send = body => {
        if (typeof body !== 'string' || !body.includes('</body>') || body.includes('/js/site-preferences.js')) {
            return send(body);
        }
        const head = '<link rel="stylesheet" href="/css/theme.css"><link rel="stylesheet" href="/css/loading.css">';
        const loadingScreen = `<div id="app-loading-screen" class="app-loading-screen" role="status" aria-live="polite"><div class="app-loading-card"><span class="app-loading-mark" aria-hidden="true">${escapeHtml(UI_CONFIG.mark)}</span><strong>${escapeHtml(UI_CONFIG.appName)}</strong><span>Loading your workspace…</span><i aria-hidden="true"></i></div></div>`;
        const scripts = `<script>document.documentElement.dataset.appVersion=${JSON.stringify(String(app.locals.appVersion || 'dev'))};</script><link rel="manifest" href="/manifest.webmanifest?v=${encodeURIComponent(String(app.locals.appVersion || 'dev'))}"><script src="/js/site-preferences.js" defer></script><script src="/js/app-runtime.js?v=${encodeURIComponent(String(app.locals.appVersion || 'dev'))}" defer></script><script src="/js/loading.js" defer></script>`;
        const html = body
            .replace('</head>', head + '</head>')
            .replace('</body>', loadingScreen + scripts + '</body>');
        return send(versionAssets(html));
    };
    next();
});
const DEFAULT_PORT = Number(process.env.PORT) || 5000;

const pagesDir = path.join(__dirname, 'pages');
const componentsDir = path.join(__dirname, 'component');
const publicDir = path.join(__dirname, 'public');

// 1. .jsx ගොනු කෙලින්ම URL එකෙන් ඉල්ලීම වැළැක්වීම (Security)
app.use((req, res, next) => {
    if (req.path.endsWith('.jsx')) {
        return res.status(404).send('Page not found');
    }
    next();
});

// 2. ෆ්‍රන්ට්එන්ඩ් ස්ථාවර ගොනු (CSS, Images ආදී) සඳහා static middleware එක
// Files linked as /css/x.css?v=abc123 never change for that "v", so browsers may keep them for a year.
// Changing a CSS/JS file changes its "v" automatically, so visitors always get the newest version.
app.use(express.static(pagesDir, {
    index: false,
    etag: true,
    setHeaders(res, filePath) {
        if (!/\.(css|js)$/.test(filePath)) return;
        const versioned = Boolean(res.req?.query?.v);
        res.setHeader('Cache-Control', IS_PRODUCTION && versioned
            ? 'public, max-age=31536000, immutable'
            : IS_PRODUCTION ? 'public, max-age=3600, stale-while-revalidate=86400' : 'no-cache');
    }
}));
app.use(express.static(publicDir, {
    index: false,
    etag: true,
    maxAge: IS_PRODUCTION ? '1h' : 0
}));
// Uptime monitors call this. It never touches the database, so it is instant and free.
app.get('/healthz', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
});

app.get('/sitemap.xml', async (req, res) => {
    const baseUrl = String(process.env.PUBLIC_BASE_URL || 'https://uovt.ypcs.com.lk').replace(/\/+$/, '');
    const entries = [
        { path: '/', changefreq: 'weekly', priority: '1.0' },
        { path: '/about', changefreq: 'monthly', priority: '0.8' },
        { path: '/services', changefreq: 'weekly', priority: '0.9' },
        { path: '/contact', changefreq: 'monthly', priority: '0.7' },
        { path: '/privacy', changefreq: 'yearly', priority: '0.3' },
        { path: '/terms', changefreq: 'yearly', priority: '0.3' }
    ];

    try {
        const store = app.locals.portalStore;
        const [categories, departments] = await Promise.all([
            store.getResourceCategories(),
            store.getActiveDepartments()
        ]);
        for (const category of categories) {
            const slug = encodeURIComponent(String(category.slug || '').trim());
            if (slug) entries.push({ path: `/services#category-${slug}`, changefreq: 'weekly', priority: '0.7' });
        }
        for (const department of departments) {
            const id = Number(department.id);
            if (Number.isSafeInteger(id) && id > 0) {
                entries.push({ path: `/services?department=${id}`, changefreq: 'weekly', priority: '0.6' });
            }
        }
    } catch (error) {
        console.error('Sitemap dynamic entries unavailable:', error);
    }

    const uniqueEntries = [...new Map(entries.map(entry => [entry.path, entry])).values()];
    const xmlEscape = value => String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
    const lastmod = new Date().toISOString().slice(0, 10);
    const body = uniqueEntries.map(entry => `    <url>
        <loc>${xmlEscape(baseUrl + entry.path)}</loc>
        <lastmod>${lastmod}</lastmod>
        <changefreq>${entry.changefreq}</changefreq>
        <priority>${entry.priority}</priority>
    </url>`).join('\n');

    res.set({ 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': PUBLIC_CACHE });
    return res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>`);
});

// Bot protection: refuse blocked devices everywhere and cap how fast one address can hit the sign-in forms.
// About / Services / Contact are the same for everybody. They skip the device cookie so the host's CDN can cache them.
const CACHEABLE_PAGES = new Set(['/about', '/services', '/contact']);
app.use((req, res, next) => (req.method === 'GET' && CACHEABLE_PAGES.has(req.path.replace(/\/+$/, ''))
    ? next()
    : app.locals.security.deviceGate(req, res, next)));
const AUTH_RATE_LIMITS = {
    '/account/login': ['student-login', 60, 600],
    '/account/signup': ['student-signup', 40, 3600],
    '/account/forgot-password': ['password-reset', 15, 3600],
    '/account/resend-verification': ['verification-resend', 15, 3600],
    '/team/admin/login': ['admin-login', 30, 600],
    '/team/develop/login': ['developer-login', 30, 600]
};
app.use(async (req, res, next) => {
    const rule = req.method === 'POST' ? AUTH_RATE_LIMITS[req.path.replace(/\/+$/, '')] : null;
    if (!rule) return next();
    if (await app.locals.security.rateLimit(req, res, ...rule)) return next();
});
app.use(async (req, res, next) => {
    if (!req.path.startsWith('/api/') && !req.path.startsWith('/team/develop/api/')) return next();
    if (await app.locals.security.rateLimit(req, res, 'api', 120, 60)) return next();
});

const MAINTENANCE_OPEN_API = new Set(['/api/translations', '/api/support/status', '/api/support-status']);
let maintenanceSettingsCache = null;
let maintenanceSettingsCacheExpiresAt = 0;
app.use(async (req, res, next) => {
    if (req.path.startsWith('/team')) return next();
    // Harmless read-only endpoints that every page script calls (language list, chat availability). Keeping them
    // open during maintenance stops red errors in the browser console of the maintenance page and the team workspaces.
    if (MAINTENANCE_OPEN_API.has(req.path)) return next();

    try {
        if (!maintenanceSettingsCache || Date.now() >= maintenanceSettingsCacheExpiresAt) {
            maintenanceSettingsCache = await app.locals.portalStore.getSystemSettings();
            maintenanceSettingsCacheExpiresAt = Date.now() + 5000;
        }
        if (!maintenanceSettingsCache.maintenanceMode) return next();

        res.setHeader('Cache-Control', 'no-store');
        if (req.path.startsWith('/api/')) return res.status(503).json({ error: 'The site is in maintenance.', maintenance: true });
        return res.status(503).send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Maintenance - ${escapeHtml(UI_CONFIG.shortName)}</title><link href="/css/global.css" rel="stylesheet"></head>
<body><main class="setup-message"><p class="account-eyebrow">PLATFORM MAINTENANCE</p><h1>We will be back soon.</h1><p>${escapeHtml(maintenanceSettingsCache.maintenanceMessage)}</p></main></body></html>`);
    } catch (error) {
        console.error('Platform availability check failed:', error);
        return res.status(503).send('Student Learning Space is temporarily unavailable. Please try again later.');
    }
});

// 3. Page handler. pages/*.jsx are compiled once (see lib/page-renderer.js) and then reused.
const pageRenderer = createPageRenderer({ rootDir: __dirname });
const handleJsxPage = async (pageName, req, res, next) => {
    try {
        const handler = await pageRenderer.load(pageName);
        if (!handler) return next();
        return await handler(req, res);
    } catch (error) {
        console.error('Server Error in .jsx file:', error);
        if (res.headersSent) return;
        return res.status(500).send(IS_PRODUCTION ? 'Something went wrong. Please try again later.' : 'Server Error in .jsx file: ' + error.message);
    }
};

app.all('/account/:action?', async (req, res, next) => {
    await handleJsxPage('account', req, res, next);
});

// Public lists that change rarely: browsers and the server both keep them for a minute.
const PUBLIC_CACHE = 'public, max-age=60, stale-while-revalidate=300';

app.get('/api/departments', async (req, res) => {
    try {
        const departments = await app.locals.portalStore.getActiveDepartments();
        res.setHeader('Cache-Control', PUBLIC_CACHE);
        return res.json(departments.map(department => ({
            id: department.id,
            name: department.name,
            faculty: department.faculty,
            university: department.university,
            universityId: department.university_id,
            isUovt: department.is_uovt
        })));
    } catch (error) {
        console.error('Department list request failed:', error);
        return res.status(503).json({ error: 'The department list is temporarily unavailable.' });
    }
});

app.get('/api/organization-options', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        res.setHeader('Cache-Control', PUBLIC_CACHE);
        return res.json(await store.getSignupOrganizationOptions());
    } catch (error) {
        console.error('Organization option request failed:', error);
        return res.status(503).json({ error: 'Campus, faculty, and department choices are temporarily unavailable.' });
    }
});

app.get('/api/translations', async (req, res) => {
    try {
        const locale = ['english', 'sinhala', 'combined'].includes(req.query.locale)
            ? req.query.locale
            : 'combined';
        const translations = await app.locals.portalStore.getTranslationMap();
        const map = Object.fromEntries(translations.map(item => {
            const value = locale === 'sinhala'
                ? item.sinhala_text || item.english_text
                : locale === 'english'
                    ? item.english_text || item.sinhala_text
                    : item.combined_text || item.sinhala_text || item.english_text;
            return [item.source_text, value || item.source_text];
        }));
        res.setHeader('Cache-Control', PUBLIC_CACHE);
        return res.json({ locale, translations: map });
    } catch (error) {
        console.error('Translation lookup failed:', error);
        return res.status(503).json({ error: 'Language choices are temporarily unavailable.' });
    }
});

registerTeam(app); // support chat API + /team workspace (lib/team.js)

app.post('/api/resource-rating', async (req, res) => {
    try {
        const token = app.locals.security.parseCookies(req).sessionToken;
        const username = token ? await app.locals.portalStore.getSession(token, 'student') : null;
        const resourceId = Number(req.body?.resourceId);
        const helpful = req.body?.helpful;
        if (!username || !Number.isSafeInteger(resourceId) || resourceId < 1 || ![true, false, 'true', 'false'].includes(helpful)) {
            return res.status(400).json({ error: 'A valid signed-in resource rating is required.' });
        }
        await app.locals.portalStore.initialize();
        const saved = await app.locals.portalStore.rateResource(resourceId, username, helpful === true || helpful === 'true');
        if (!saved) return res.status(404).json({ error: 'That resource is no longer available.' });
        const rating = await app.locals.portalStore.getResourceRating(resourceId);
        res.setHeader('Cache-Control', 'no-store');
        return res.json({ helpful: Number(rating.helpful), notHelpful: Number(rating.not_helpful), total: Number(rating.total) });
    } catch (error) {
        console.error('Resource rating request failed:', error);
        return res.status(503).json({ error: 'Resource feedback is temporarily unavailable.' });
    }
});

app.post('/api/student-pins', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        const token = app.locals.security.parseCookies(req).sessionToken;
        const username = token ? await store.getSession(token, 'student') : null;
        const resourceId = Number(req.body?.resourceId);
        if (!username || !Number.isSafeInteger(resourceId) || resourceId < 1) {
            return res.status(400).json({ error: 'A valid signed-in resource is required.' });
        }
        await store.initialize();
        const profile = await store.getStudentProfile(username);
        if (!profile?.department_id) return res.status(403).json({ error: 'Complete your profile before pinning resources.' });
        const saved = await store.pinStudentResource(username, resourceId, profile.department_id);
        if (!saved) {
            const pins = await store.getStudentPins(username, profile.department_id);
            return res.status(pins.length >= 5 ? 409 : 404).json({
                error: pins.length >= 5 ? 'Your Pin Board is full. Unpin a resource before adding another.' : 'That resource is not available to your account.'
            });
        }
        res.setHeader('Cache-Control', 'no-store');
        return res.status(201).json({ resourceId: Number(saved.resource_id) });
    } catch (error) {
        console.error('Student pin request failed:', error);
        return res.status(503).json({ error: 'Pin Board is temporarily unavailable.' });
    }
});

app.delete('/api/student-pins', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        const token = app.locals.security.parseCookies(req).sessionToken;
        const username = token ? await store.getSession(token, 'student') : null;
        const resourceId = Number(req.body?.resourceId);
        if (!username || !Number.isSafeInteger(resourceId) || resourceId < 1) {
            return res.status(400).json({ error: 'A valid signed-in resource is required.' });
        }
        await store.initialize();
        const removed = await store.unpinStudentResource(username, resourceId);
        res.setHeader('Cache-Control', 'no-store');
        return res.json({ resourceId, removed: Boolean(removed) });
    } catch (error) {
        console.error('Student unpin request failed:', error);
        return res.status(503).json({ error: 'Pin Board is temporarily unavailable.' });
    }
});

app.post('/api/resource-click', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        const token = app.locals.security.parseCookies(req).sessionToken;
        const username = token ? await store.getSession(token, 'student') : null;
        const resourceId = Number(req.body?.resourceId);
        if (!username || !Number.isSafeInteger(resourceId) || resourceId < 1) {
            return res.status(400).json({ error: 'A valid signed-in resource is required.' });
        }
        await store.initialize();
        if ((await store.getSystemSettings()).featureResourceDownloads === false) {
            return res.status(503).json({ error: 'Resource downloads are temporarily disabled.' });
        }
        const saved = await store.recordResourceClick(resourceId, username);
        if (!saved) return res.status(404).json({ error: 'That resource is no longer available.' });
        res.setHeader('Cache-Control', 'no-store');
        return res.status(204).end();
    } catch (error) {
        console.error('Resource click tracking failed:', error);
        return res.status(503).json({ error: 'Resource usage tracking is temporarily unavailable.' });
    }
});

app.post('/api/announcements/:id/dismiss', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        const token = app.locals.security.parseCookies(req).sessionToken;
        const username = token ? await store.getSession(token, 'student') : null;
        const id = Number(req.params.id);
        if (!username || !Number.isSafeInteger(id) || id < 1) {
            return res.status(400).json({ error: 'A valid signed-in announcement is required.' });
        }
        await store.initialize();
        await store.dismissAnnouncement(id, username);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(204).end();
    } catch (error) {
        console.error('Announcement dismissal failed:', error);
        return res.status(503).json({ error: 'Announcement could not be dismissed.' });
    }
});

app.get('/team/admin/api/stats', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        if (!await isAdminAuthenticated(req, store)) {
            return res.status(401).json({ error: 'Admin authentication is required.' });
        }
        await store.initialize();
        res.setHeader('Cache-Control', 'no-store');
        const [stats, capacity, unread] = await Promise.all([
            store.getAdminDashboardStats(),
            store.getUserCapacity(),
            store.countUnreadNotifications('admin')
        ]);
        return res.json({ ...stats, capacity, unreadNotifications: unread });
    } catch (error) {
        console.error('Admin dashboard statistics request failed:', error);
        return res.status(503).json({ error: 'Dashboard statistics are temporarily unavailable.' });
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

app.post('/team/admin/announcements', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        if (!await isAdminAuthenticated(req, store)) return res.redirect(302, '/team/admin/login');
        await store.initialize();
        const action = req.body?.action;
        if (action === 'toggle') {
            const id = Number(req.body?.id);
            const active = req.body?.active === 'true';
            if (Number.isSafeInteger(id) && id > 0) await store.setAnnouncementActive(id, active);
        } else if (action === 'create') {
            const title = cleanAnnouncementText(req.body?.title, 160);
            const message = cleanAnnouncementText(req.body?.message, 2000);
            const severity = ['info', 'success', 'warning', 'critical'].includes(req.body?.severity)
                ? req.body.severity
                : 'info';
            const expiresAt = normalizeAnnouncementExpiry(req.body?.expiresAt);
            if (!title || !message) return res.redirect(303, '/team/admin/dashboard?announcement=invalid');
            await store.createAnnouncement({
                severity, title, message, expiresAt,
                createdBy: process.env.ADMIN_USERNAME || 'admin'
            });
        }
        return res.redirect(303, '/team/admin/dashboard?announcement=saved');
    } catch (error) {
        console.error('Admin announcement update failed:', error);
        return res.redirect(303, '/team/admin/dashboard?announcement=error');
    }
});

app.post('/team/develop/settings', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        const developer = await app.locals.developerAuth.require(req, res);
        if (!developer) return;
        const flag = value => ['true', 'false'].includes(value);
        if (!flag(req.body?.emailVerificationRequired) || !flag(req.body?.maintenanceMode)
            || !flag(req.body?.requireAdminApproval)
            || typeof req.body?.maintenanceMessage !== 'string') {
            return res.status(400).send('Choose valid verification, approval and maintenance settings.');
        }
        const maintenanceMessage = req.body.maintenanceMessage.trim();
        if (!maintenanceMessage || maintenanceMessage.length > 500) {
            return res.status(400).send('The maintenance message must contain 1 to 500 characters.');
        }
        await store.updateSystemSettings({
            emailVerificationRequired: req.body.emailVerificationRequired === 'true',
            maintenanceMode: req.body.maintenanceMode === 'true',
            requireAdminApproval: req.body.requireAdminApproval === 'true',
            ...(flag(req.body?.featureRegistrations) ? { featureRegistrations: req.body.featureRegistrations === 'true' } : {}),
            ...(flag(req.body?.featureSubmissions) ? { featureSubmissions: req.body.featureSubmissions === 'true' } : {}),
            ...(flag(req.body?.featureResourceDownloads) ? { featureResourceDownloads: req.body.featureResourceDownloads === 'true' } : {}),
            ...(flag(req.body?.supportBotEnabled) ? { supportBotEnabled: req.body.supportBotEnabled === 'true' } : {}),
            maintenanceMessage
        }, developer);
        await store.recordSecurityEvent({ eventType: 'settings_changed', actor: developer, detail: 'Developer updated the platform controls.' });
        maintenanceSettingsCache = null;
        maintenanceSettingsCacheExpiresAt = 0;
        return res.redirect(303, '/team/develop/dashboard?saved=1');
    } catch (error) {
        console.error('Developer settings update failed:', error);
        return res.status(503).send('Developer settings could not be saved. Please try again later.');
    }
});

function deploymentInfo() {
    return {
        provider: process.env.VERCEL ? 'Vercel' : 'self-hosted',
        status: 'running',
        deploymentId: process.env.VERCEL_DEPLOYMENT_ID || null,
        commit: process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || process.env.BUILD_ID || null,
        branch: process.env.VERCEL_GIT_COMMIT_REF || process.env.GITHUB_REF_NAME || null,
        builtAt: process.env.VERCEL_GIT_COMMIT_AUTHOR_LOGIN ? null : (process.env.BUILD_TIME || null)
    };
}

function toCsv(columns, rows) {
    const cell = value => {
        if (value === null || value === undefined) return '';
        let text = typeof value === 'object' ? JSON.stringify(value) : String(value);
        if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
        return `"${text.replace(/"/g, '""')}"`;
    };
    return [columns.map(cell).join(','), ...rows.map(row => columns.map(column => cell(row[column])).join(','))].join('\r\n');
}

// Developer console: read-only SQL (see lib/dev-console.js for the safety rules).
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

app.all('/team/develop/:action?', async (req, res, next) => {
    const action = req.params.action || 'index';
    const pages = {
        dashboard: 'develop/dashboard',
        security: 'develop/security',
        accounts: 'develop/accounts',
        database: 'develop/database',
        console: 'develop/console',
        system: 'develop/system',
        index: 'develop/login',
        login: 'develop/login',
        logout: 'develop/login'
    };
    if (!pages[action]) return res.status(404).send('Developer page not found.');
    req.params.action = action;
    return await handleJsxPage(pages[action], req, res, next);
});

app.post('/team/admin/account-limit', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        if (!await isAdminAuthenticated(req, store)) return res.redirect(302, '/team/admin/login');
        try {
            await store.updateAdminUserLimit(req.body?.limit, process.env.ADMIN_USERNAME);
            return res.redirect(303, '/team/admin/dashboard?limit=saved');
        } catch (error) {
            if (error.code === 'PORTAL_DEVELOPER_LIMIT_LOCKED') return res.redirect(303, '/team/admin/dashboard?limit=locked');
            if (error instanceof TypeError) return res.redirect(303, '/team/admin/dashboard?limit=invalid');
            throw error;
        }
    } catch (error) {
        console.error('Admin account limit update failed:', error);
        return res.status(503).send('The account limit could not be saved. Please try again later.');
    }
});

app.post('/team/admin/notifications', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        if (!await isAdminAuthenticated(req, store)) return res.redirect(302, '/team/admin/login');
        await store.markNotificationsRead('admin');
        return res.redirect(303, '/team/admin/dashboard');
    } catch (error) {
        console.error('Admin notification update failed:', error);
        return res.status(503).send('Notifications could not be updated. Please try again later.');
    }
});

app.post('/team/admin/submit', bulkUpload.single('file'), async (req, res, next) => {
    req.bulkRows = parseBulkRows(req.file);
    await handleJsxPage('admin/submit', req, res, next);
});

app.all('/team/admin/:action?', async (req, res, next) => {
    const action = req.params.action || 'index';
    const pages = {
        dashboard: 'admin/dashboard',
        users: 'admin/users',
        sessions: 'admin/sessions',
        translator: 'admin/translator',
        submit: 'admin/submit',
        settings: 'admin/settings',
        site: 'admin/site',
        support: 'admin/support',
        login: 'admin/login',
        logout: 'admin/login'
    };
    const pageName = action === 'index'
        ? 'admin/login'
        : pages[action];
    if (!pageName) return res.status(404).send('Admin page not found.');
    await handleJsxPage(pageName, req, res, next);
});

app.all('/submit', async (req, res, next) => {
    if (req.method === 'GET') return res.redirect(302, '/team/admin/submit');
    req.params.action = 'submit';
    await handleJsxPage('admin/submit', req, res, next);
});

app.all('/login', async (req, res, next) => {
    await handleJsxPage('login', req, res, next);
});

const isAdminAuthenticated = checkAdminSession;

// Adds ?v=<hash of the file> to /css/*.css and /js/*.js links (see the static middleware above).
const assetVersions = new Map();
function assetVersion(urlPath) {
    const cached = assetVersions.get(urlPath);
    if (cached && IS_PRODUCTION) return cached;
    try {
        const content = fs.readFileSync(path.join(pagesDir, urlPath));
        const version = crypto.createHash('md5').update(content).digest('hex').slice(0, 8);
        assetVersions.set(urlPath, version);
        return version;
    } catch {
        return '';
    }
}
function versionAssets(html) {
    return html.replace(/((?:href|src)=["'])(\/(?:css|js)\/[A-Za-z0-9._-]+\.(?:css|js))(["'])/g, (match, open, url, close) => {
        const version = assetVersion(url);
        return version ? `${open}${url}?v=${version}${close}` : match;
    });
}

function cleanAnnouncementText(value, maxLength) {
    if (typeof value !== 'string') return '';
    return value.trim().replace(/\s+/g, ' ').slice(0, maxLength);
}

function normalizeAnnouncementExpiry(value) {
    if (typeof value !== 'string' || !value.trim()) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseBulkRows(file) {
    if (!file?.buffer || file.size > 5 * 1024 * 1024) return [];
    try {
        const workbook = XLSX.read(file.buffer, { type: 'buffer', dense: true });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        return XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false }).map(row => {
            const normalized = Object.fromEntries(Object.entries(row).map(([key, value]) => [
                String(key).trim().toLowerCase().replace(/[\s_-]+/g, ''),
                String(value ?? '').trim()
            ]));
            return {
                category: normalized.category || '',
                semester: normalized.semester || '',
                title: (normalized.title || normalized.subject || '').slice(0, 160),
                linkType: normalized.linktype || normalized.type || 'default',
                label: (normalized.label || normalized.linklabel || '').slice(0, 120),
                url: normalized.url || normalized.linkurl || ''
            };
        });
    } catch (error) {
        console.error('Bulk resource file parsing failed:', error);
        return [];
    }
}

// අනෙකුත් සියලුම පිටු සඳහා රවුටරය
app.get('/:page?', async (req, res, next) => {
    let pageName = req.params.page || 'index';

    if (pageName.endsWith('.jsx')) {
        pageName = pageName.replace(/\.jsx$/, '');
    }

    await handleJsxPage(pageName, req, res, next);
});

// 4. සියලුම නොපවතින පිටු සඳහා අභිරුචි (Custom) 404 Handler එක
app.use((req, res) => {
    res.status(404).send(`
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>404 - Not Found</title>
            <link href="/css/global.css" rel="stylesheet">
        </head>
        <body class="error-page">
            <h1>404</h1>
            <p>Oops! ඔබ ඉල්ලන පිටුව හමුවුණේ නැත.</p>
            <a href="/">මුල් පිටුවට යන්න</a>
        </body>
        </html>
    `);
});

const startServer = (port = DEFAULT_PORT, attempts = 0) => {
    const server = app.listen(port, () => {
        console.log('Server running on http://localhost:' + port);
    });

    server.on('error', (error) => {
        if (error.code === 'EADDRINUSE' && attempts < 10) {
            console.warn(`Port ${port} is busy. Trying ${port + 1}...`);
            server.close(() => startServer(port + 1, attempts + 1));
            return;
        }

        throw error;
    });
};

if (!process.env.VERCEL) {
    startServer();
}

export default app;