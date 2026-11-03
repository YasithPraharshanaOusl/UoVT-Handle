import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import crypto from 'crypto';
import compression from 'compression';
import { createPageRenderer } from './lib/page-renderer.js';
import { escapeHtml } from './lib/html.js';
import { isAdminAuthenticated as checkAdminSession } from './lib/admin-auth.js';
import { checkConfig, normalizeProcessEnv, APP_SHORT_NAME } from './lib/config.js';
import { createPortalStore } from './lib/portal-store.js';
import { createMailService } from './lib/mail-service.js';
import { createSecurity } from './lib/security.js';
import { createDeveloperAuth } from './lib/developer-auth.js';
import * as developerUi from './lib/developer-ui.js';
import { createSiteContent } from './lib/site-content.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env.local') });
dotenv.config({ path: path.join(__dirname, '.env') });
normalizeProcessEnv(); // trims stray spaces in variable names/values

const IS_PRODUCTION = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
for (const warning of checkConfig()) console.warn('[config]', warning);

const app = express();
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
app.locals.siteContent = createSiteContent({ store: app.locals.portalStore });
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    if (req.path.startsWith('/develop') || req.path.startsWith('/admin')) {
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
        const head = '<link rel="stylesheet" href="/css/theme.css">';
        const scripts = '<script src="/js/site-preferences.js" defer></script><script src="/js/loading.js" defer></script>';
        const html = body
            .replace('</head>', head + '</head>')
            .replace('</body>', scripts + '</body>');
        return send(versionAssets(html));
    };
    next();
});
const DEFAULT_PORT = Number(process.env.PORT) || 5000;

const pagesDir = path.join(__dirname, 'pages');
const componentsDir = path.join(__dirname, 'component');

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
        res.setHeader('Cache-Control', IS_PRODUCTION ? 'public, max-age=3600, stale-while-revalidate=86400' : 'no-cache');
    }
}));
app.use((req, res, next) => {
    if (req.query.v && /^\/(css|js)\//.test(req.path) && IS_PRODUCTION) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
    next();
});

// Uptime monitors call this. It never touches the database, so it is instant and free.
app.get('/healthz', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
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
    '/admin/login': ['admin-login', 30, 600],
    '/develop/login': ['developer-login', 30, 600]
};
app.use(async (req, res, next) => {
    const rule = req.method === 'POST' ? AUTH_RATE_LIMITS[req.path.replace(/\/+$/, '')] : null;
    if (!rule) return next();
    if (await app.locals.security.rateLimit(req, res, ...rule)) return next();
});

let maintenanceSettingsCache = null;
let maintenanceSettingsCacheExpiresAt = 0;
app.use(async (req, res, next) => {
    if (req.path.startsWith('/admin') || req.path.startsWith('/develop')) return next();

    try {
        if (!maintenanceSettingsCache || Date.now() >= maintenanceSettingsCacheExpiresAt) {
            maintenanceSettingsCache = await app.locals.portalStore.getSystemSettings();
            maintenanceSettingsCacheExpiresAt = Date.now() + 5000;
        }
        if (!maintenanceSettingsCache.maintenanceMode) return next();

        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Maintenance - ${APP_SHORT_NAME}</title><link href="/css/global.css" rel="stylesheet"></head>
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

app.get('/admin/api/stats', async (req, res) => {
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

app.get('/develop/api/stats', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        if (!await app.locals.developerAuth.require(req, res, { api: true })) return;
        await store.initialize();
        const [stats, overview, capacity] = await Promise.all([
            store.getAdminDashboardStats(),
            store.getSystemOverview(),
            store.getUserCapacity()
        ]);
        return res.json({ ...stats, overview, capacity });
    } catch (error) {
        console.error('Developer dashboard statistics request failed:', error);
        return res.status(503).json({ error: 'Developer dashboard data is temporarily unavailable.' });
    }
});

app.post('/develop/settings', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        const developer = await app.locals.developerAuth.require(req, res);
        if (!developer) return;
        const flag = value => ['true', 'false'].includes(value);
        if (!flag(req.body?.emailVerificationRequired) || !flag(req.body?.maintenanceMode)
            || !flag(req.body?.requireAdminApproval) || typeof req.body?.maintenanceMessage !== 'string') {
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
            maintenanceMessage
        }, developer);
        await store.recordSecurityEvent({ eventType: 'settings_changed', actor: developer, detail: 'Developer updated the platform controls.' });
        maintenanceSettingsCache = null;
        maintenanceSettingsCacheExpiresAt = 0;
        return res.redirect(303, '/develop/dashboard?saved=1');
    } catch (error) {
        console.error('Developer settings update failed:', error);
        return res.status(503).send('Developer settings could not be saved. Please try again later.');
    }
});

// Developer console: read-only SQL (see lib/dev-console.js for the safety rules).
app.get('/develop/api/schema', async (req, res) => {
    try {
        if (!await app.locals.developerAuth.require(req, res, { api: true })) return;
        await app.locals.portalStore.initialize();
        return res.json({ schema: await app.locals.portalStore.getConsoleSchema() });
    } catch (error) {
        console.error('Console schema request failed:', error);
        return res.status(503).json({ error: 'The table list is temporarily unavailable.' });
    }
});

app.post('/develop/api/query', async (req, res) => {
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

app.all('/develop/:action?', async (req, res, next) => {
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

app.post('/admin/account-limit', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        if (!await isAdminAuthenticated(req, store)) return res.redirect(302, '/admin/login');
        try {
            await store.updateAdminUserLimit(req.body?.limit, process.env.ADMIN_USERNAME);
            return res.redirect(303, '/admin/dashboard?limit=saved');
        } catch (error) {
            if (error.code === 'PORTAL_DEVELOPER_LIMIT_LOCKED') return res.redirect(303, '/admin/dashboard?limit=locked');
            if (error instanceof TypeError) return res.redirect(303, '/admin/dashboard?limit=invalid');
            throw error;
        }
    } catch (error) {
        console.error('Admin account limit update failed:', error);
        return res.status(503).send('The account limit could not be saved. Please try again later.');
    }
});

app.post('/admin/notifications', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        if (!await isAdminAuthenticated(req, store)) return res.redirect(302, '/admin/login');
        await store.markNotificationsRead('admin');
        return res.redirect(303, '/admin/dashboard');
    } catch (error) {
        console.error('Admin notification update failed:', error);
        return res.status(503).send('Notifications could not be updated. Please try again later.');
    }
});

app.all('/admin/:action?', async (req, res, next) => {
    const action = req.params.action || 'index';
    const pages = {
        dashboard: 'admin/dashboard',
        users: 'admin/users',
        translator: 'admin/translator',
        submit: 'admin/submit',
        settings: 'admin/settings',
        site: 'admin/site',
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
    if (req.method === 'GET') return res.redirect(302, '/admin/submit');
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