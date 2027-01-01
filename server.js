import { registerResourceStudio } from './lib/resource-studio.js';
import { registerThemeStudio } from './lib/theme-studio.js';
import { registerTeam } from './lib/team.js';
import { registerTeamChat } from './lib/team-chat.js';
import { registerManagementTeam } from './lib/management-team.js';
import { registerModeratorTeam } from './lib/moderator-team.js';
import { registerLecturerTeam } from './lib/lecturer-team.js';
import { registerTranslatorTeam } from './lib/translator-team.js';
import { registerApi } from './api/index.js';
import { PUBLIC_CACHE } from './api/helpers.js';
import { isEdgeCacheable } from './lib/public-cache.js';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { renderErrorPage } from './lib/error-pages.js';
import { requestContext, installRequestLogging } from './lib/request-context.js';
import { setContentSecurityPolicy } from './lib/content-security-policy.js';
import crypto from 'crypto';
import compression from 'compression';
import multer from 'multer';
import { readSheet } from 'read-excel-file/node';
import { createPageRenderer } from './lib/page-renderer.js';
import { escapeHtml } from './lib/html.js';
import { adminMay, adminUsername } from './lib/admin-auth.js';
import { runAnnouncementAction } from './lib/announcement-admin.js';
import { recordAdminAudit } from './lib/admin-audit.js';
import { checkConfig, normalizeProcessEnv } from './lib/config.js';
import { getUiConfig, pageTitle } from './lib/ui-config.js';
import { buildHeadMeta, readTitle } from './lib/head-meta.js';
import { createPortalStore } from './lib/portal-store.js';
import { createMailService } from './lib/mail-service.js';
import { createSecurity } from './lib/security.js';
import { createHackerTrap } from './lib/hacker-trap.js';
import { createDeveloperAuth } from './lib/developer-auth.js';
import * as developerUi from './lib/developer-ui.js';
import { deepHealth } from './lib/health.js';
import { SPECULATION_RULES_TAG } from './lib/speculation.js';
import { createStatusChecker } from './lib/status-page.js';
import { createMaintenanceGate } from './lib/maintenance-gate.js';
import { activePauseUntil } from './lib/support-chat-pause.js';
import * as adminUi from './lib/admin-ui.js';
import { createSiteContent } from './lib/site-content.js';
import { createRuntimeMonitor } from './lib/runtime-monitor.js';
import { createLinkCheckJob } from './lib/link-check-job.js';
import { checkLink } from './lib/link-check.js';
import { loadEnvFiles } from './lib/load-env.js';
import { createLegacyAssets, LEGACY_ASSET_REVISION } from './lib/legacy-assets.js';
import { autoSetupDatabase } from './lib/auto-setup.js';
import { startScheduler } from './lib/scheduler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const settingsFile = loadEnvFiles(__dirname); // ullms.conf, then .env.local, then .env (a real environment variable always wins)
if (settingsFile.file) console.log(`[config] Settings file: ${settingsFile.file} (${settingsFile.applied.length} settings used)`);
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
// A short id on every response (header X-Request-Id), so a screenshot or an error message can be matched to one log line.
app.use((req, res, next) => {
    const incoming = String(req.headers['x-request-id'] || '');
    req.id = /^[A-Za-z0-9._-]{8,64}$/.test(incoming) ? incoming : crypto.randomBytes(6).toString('hex');
    res.setHeader('X-Request-Id', req.id);
    next();
});
// The id is also written in front of every log line of the request and added to every JSON error body (status 500 and above).
installRequestLogging();
app.use(requestContext);
app.use(compression());
// Vercel and most hosts put one proxy in front; req.ip is then the real visitor. Set TRUST_PROXY (a number of hops) if your host differs.
app.set('trust proxy', Number.isInteger(Number(process.env.TRUST_PROXY)) && process.env.TRUST_PROXY !== '' ? Number(process.env.TRUST_PROXY) : 1);
app.locals.portalStore = createPortalStore();
app.locals.appVersion = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || process.env.BUILD_ID || 'dev';
app.locals.linkCheckJob = createLinkCheckJob({ store: app.locals.portalStore, check: checkLink });
app.locals.mailService = createMailService();
app.locals.security = createSecurity(app.locals.portalStore, { mailService: app.locals.mailService });
app.locals.hackerTrap = createHackerTrap({ security: app.locals.security, store: app.locals.portalStore });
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
    const translatorVoice = /^\/(?:team\/)?translator\/(?:phrases|toolkit)\/?$/.test(req.path);
    res.setHeader('Permissions-Policy', `camera=(), microphone=${translatorVoice ? '(self)' : '()'}, geolocation=(), payment=()`);
    // Keep report-only mode until compatibility has been verified across public and staff pages.
    setContentSecurityPolicy(res);
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    if (req.path.startsWith('/team/develop') || req.path.startsWith('/team/admin') || req.path.startsWith('/team')) {
        res.setHeader('Cache-Control', 'no-store');
    }
    // Private areas and data endpoints never belong in a search engine.
    if (/^\/(team|account|api|status)(\/|$)|^\/(?:translator|translate)(?:\/|$)|^\/healthz$/.test(req.path)) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
});
// The student CSV import posts a whole file (up to about 900 KB of text, more once it is form-encoded); every other form stays at 100 KB.
app.use('/team/admin/student-import', express.urlencoded({ extended: true, limit: '3mb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));
app.use(express.json({ limit: '100kb' }));
app.use(app.locals.security.sameOriginGuard);
// Runs inside <head> before the first paint: applies the saved theme, text size and style (pages/js/theme-boot.js).
const THEME_BOOT_SCRIPT = `<script>${fs.readFileSync(path.join(__dirname, 'pages', 'js', 'theme-boot.js'), 'utf8').replace(/<\/script/gi, '<\\/script')}</script>`;
// Staff pages (admin, developer, support, team hub, team chat) get the theme only. The student chat button,
// the language list and the display-settings panel (site-preferences.js) are for student and public pages.
const STAFF_PAGE = /^\/(?:translate|lecturer|translator)(?:\/|$)|^\/team(?:\/(?:admin|resource-studio|develop|support|management|moderator|translator|lecturer|collaboration|chat|representative\/chat)(?:\/|$)|\/?$)/;
app.use((req, res, next) => {
    const send = res.send.bind(res);
    res.send = body => {
        if (typeof body !== 'string' || !body.includes('</body>')) return send(body);
        const hasFavicon = /<link\b[^>]*\brel=["'][^"']*\bicon\b/i.test(body);
        const headHtml = (/<head[\s\S]*?<\/head>/i.exec(body) || [''])[0];
        // description, theme-color and (public pages) canonical + Open Graph, from lib/head-meta.js; never doubles a tag the page wrote.
        const metaTags = buildHeadMeta({ pathname: req.path, title: readTitle(headHtml), head: headHtml });
        const hasTouchIcon = /<link\b[^>]*\brel=["']apple-touch-icon/i.test(body);
        const touchIcon = hasTouchIcon ? '' : '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">';
        const publicPalette = headHtml.includes('/css/content.css')
            ? '<link rel="stylesheet" href="/css/public-content-theme.css">' : '';
        const withFavicon = (hasFavicon
            ? body
            : body.replace('</head>', '<link rel="icon" type="image/png" href="/fevicon.png"></head>')
        ).replace('</head>', touchIcon + metaTags + publicPalette + '</head>');
        if (withFavicon.includes('/js/site-preferences.js')) return send(withFavicon);
        if (withFavicon.includes('data-team-chat-shell') && /^\/team(?:\/(?:admin|develop|management|moderator|support|lecturer|translator|representative))?\/chat\/?$/.test(req.path)) return send(versionAssets(withFavicon.replace('</head>', THEME_BOOT_SCRIPT + '<link rel="stylesheet" href="/css/tokens.css"></head>')));
        const staffPage = STAFF_PAGE.test(req.path);
        // styles.css = the Classic / Modern / Professional / Bold / Blossom looks. THEME_BOOT_SCRIPT applies the saved theme, size and style before the first paint (no flash).
        const earlyStyle = THEME_BOOT_SCRIPT;
        const wantsBirthday = /(?:^|;\s*)sessionToken=/.test(req.headers.cookie || '') && !/^\/team(?:\/|$)/.test(req.path) && !/^\/(?:translate|lecturer|translator)(?:\/|$)/.test(req.path);
        // A page the CDN may keep is the same for everybody, so it cannot know who is signed in. Instead a tiny script loads the
        // birthday files only in a browser that has already shown the birthday check (birthday.js leaves the 'ullms-birthday' key).
        const lazyBirthday = !wantsBirthday && res.locals && res.locals.edgeCached === true;
        const lazyBirthdayScript = lazyBirthday ? `<script>try{if(localStorage.getItem('ullms-birthday')){var l=document.createElement('link');l.rel='stylesheet';l.href='/css/birthday.css';document.head.appendChild(l);var s=document.createElement('script');s.src='/js/birthday.js';s.defer=true;document.body.appendChild(s);}}catch(e){}</script>` : '';
        // pages/js/tv-polyfills.js fills in browser features that 2020-2021 Smart TV browsers lack; it must run before any other script.
        const head = (staffPage ? '' : '<script src="/js/tv-polyfills.js"></script>') + earlyStyle + '<link rel="stylesheet" href="/css/tokens.css"><link rel="stylesheet" href="/css/theme.css"><link rel="stylesheet" href="/css/styles.css"><link rel="stylesheet" href="/css/loading.css"><link rel="stylesheet" href="/css/print.css" media="print">' + (wantsBirthday ? '<link rel="stylesheet" href="/css/birthday.css">' : '');
        const loadingScreen = `<div id="app-loading-screen" class="app-loading-screen is-hidden" role="status" aria-live="polite"><div class="app-loading-card"><span class="app-loading-mark" aria-hidden="true">${escapeHtml(UI_CONFIG.mark)}</span><strong>${escapeHtml(UI_CONFIG.appName)}</strong><span>Loading your workspace…</span><i aria-hidden="true"></i><p class="app-loading-note" data-loading-note hidden></p><div class="app-loading-actions" data-loading-actions hidden><button type="button" class="app-loading-btn" data-loading-retry>Retry</button><button type="button" class="app-loading-btn is-quiet" data-loading-cancel>Cancel</button></div></div></div>`;
        const scripts = `<script>document.documentElement.dataset.appVersion=${JSON.stringify(String(app.locals.appVersion || 'dev'))};</script><link rel="manifest" href="/manifest.webmanifest?v=${encodeURIComponent(String(app.locals.appVersion || 'dev'))}"><script src="/js/display-panel.js" defer></script><script src="/js/site-preferences.js" defer></script><script src="/js/tv-dpad.js" defer></script><script src="/js/app-runtime.js?v=${encodeURIComponent(String(app.locals.appVersion || 'dev'))}" defer></script><script src="/js/loading.js" defer></script><script src="/js/scroll-memory.js" defer></script>${SPECULATION_RULES_TAG} ${wantsBirthday ? '<script src="/js/birthday.js" defer></script>' : ''}<script src="/js/seasonal-layers.js" defer></script><script src="/js/special-day-effects.js" defer></script>${lazyBirthdayScript}`;
        const staffScripts = `<script>document.documentElement.dataset.appVersion=${JSON.stringify(String(app.locals.appVersion || 'dev'))};</script><link rel="manifest" href="/manifest.webmanifest?v=${encodeURIComponent(String(app.locals.appVersion || 'dev'))}"><script src="/js/app-runtime.js?v=${encodeURIComponent(String(app.locals.appVersion || 'dev'))}" defer></script><script src="/js/loading.js" defer></script><script src="/js/staff-shortcuts.js" defer></script>`;
        const publicShell = !staffPage && (withFavicon.includes('data-public-nav') || withFavicon.includes('data-public-footer')) ? '<link rel="stylesheet" href="/css/public-shell.css">' : '';
        const html = withFavicon
            .replace('</head>', head + publicShell + '</head>')
            .replace('</body>', loadingScreen + (staffPage ? staffScripts : scripts) + '</body>');
        return send(versionAssets(html));
    };
    next();
});
const DEFAULT_PORT = Number(process.env.PORT) || 5000;

const pagesDir = path.join(__dirname, 'pages');
const componentsDir = path.join(__dirname, 'component');
const publicDir = path.join(__dirname, 'public');

// 1. Prevent direct requests for .jsx files.
app.use((req, res, next) => {
    // Check the decoded path: /bot.js%78 would otherwise slip past and the static middleware would serve the source.
    let decoded = req.path;
    try { decoded = decodeURIComponent(decodeURIComponent(req.path)); } catch { /* keep raw path */ }
    if (/\.jsx$/i.test(decoded) || /\.jsx$/i.test(req.path)) {
        return res.status(404).send('Page not found');
    }
    next();
});

// 2. Serve static frontend assets such as CSS and images.
// Files linked as /css/x.css?v=abc123 never change for that "v", so browsers may keep them for a year.
// Changing a CSS/JS file changes its "v" automatically, so visitors always get the newest version.
// /js/*.js and /css/*.css are converted for older Smart TV browsers first (lib/legacy-assets.js); anything it skips falls through to the plain files below.
app.use(createLegacyAssets({
    pagesDir,
    cacheControl: req => IS_PRODUCTION && req.query && req.query.v
        ? 'public, max-age=31536000, immutable'
        : IS_PRODUCTION ? 'public, max-age=3600, stale-while-revalidate=86400' : 'no-cache'
}));
app.use(express.static(pagesDir, {
    index: false,
    redirect: false, // /team must not redirect to /team/ just because a folder named pages/team exists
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
// The deep check asks Postgres, MongoDB and Redis one tiny question each and shows the time. It needs the developer
// session, so a stranger cannot make the databases work, and a monitor on plain /healthz keeps costing nothing.
// The developer cookie is only sent under /team/develop, so a browser uses /team/develop/health; /healthz?deep=1
// is for tools that send the cookie themselves.
async function sendDeepHealth(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    try {
        const developer = await app.locals.developerAuth.require(req, res, { api: true, capability: 'developer.console.use' });
        if (!developer) return;
        const store = app.locals.portalStore;
        const report = await deepHealth({
            pingPostgres: () => store.pingDatabase(),
            staffDefaults: async () => ({ admin: await store.staffCredentials.usingDefaults('admin'), developer: await store.staffCredentials.usingDefaults('developer') })
        });
        return res.status(report.ok ? 200 : 503).json(report);
    } catch (error) {
        console.error('Deep health check failed:', error.code || error.message);
        return res.status(500).json({ ok: false, error: 'The deep check could not run.' });
    }
}
app.get('/healthz', (req, res) => {
    if ('deep' in req.query) return sendDeepHealth(req, res);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: true });
});
app.get('/team/develop/health', sendDeepHealth);

// The public /status page (pages/status.jsx) reads this one shared check. It is built here, not in the page, because a
// page is bundled without npm packages and lib/health.js needs the MongoDB driver. See lib/status-page.js.
app.locals.statusChecker = createStatusChecker({
    run: async () => {
        const store = app.locals.portalStore;
        const [report, maintenance] = await Promise.all([
            deepHealth({ pingPostgres: () => store.pingDatabase() }),
            Promise.resolve().then(() => store.getSystemSettings()).then(settings => Boolean(settings?.maintenanceMode || activePauseUntil(settings?.adminPausedUntil)), () => false)
        ]);
        return { report, maintenance };
    }
});

app.get('/sitemap.xml', async (req, res) => {
    const baseUrl = String(process.env.PUBLIC_BASE_URL || 'https://ullms.ypcs.com.lk').replace(/\/+$/, '');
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
// The six public pages are the same for every anonymous visitor. They skip the device cookie so the host's CDN can cache them
// (lib/public-cache.js). A request that carries a session cookie goes through the normal device check and stays private.
app.use(app.locals.hackerTrap.jailGate);
app.use((req, res, next) => (isEdgeCacheable(req)
    ? next()
    : app.locals.security.deviceGate(req, res, next)));
// Hacker trap: scanner probes and attack strings are logged, slowed down and escalated (lib/hacker-trap.js).
app.use(app.locals.hackerTrap.trapGate);
const AUTH_RATE_LIMITS = {
    '/account/login': ['student-login', 60, 600],
    '/account/signup': ['student-signup', 40, 3600],
    '/account/forgot-password': ['password-reset', 15, 3600],
    '/account/reset-password': ['password-reset-submit', 20, 3600],
    '/account/resend-verification': ['verification-resend', 15, 3600],
    '/account/appeal': ['block-appeal', 10, 3600],
    '/team/admin/login': ['admin-login', 30, 600],
    '/team/support/login': ['staff-login', 30, 600],
    '/team/moderator/login': ['moderator-login', 25, 600],
    '/translator/login': ['translator-login', 20, 600],
    '/team/translator/login': ['translator-login', 20, 600],
    '/team/develop/login': ['developer-login', 30, 600]
};
app.use(async (req, res, next) => {
    const rule = req.method === 'POST' ? AUTH_RATE_LIMITS[req.path.replace(/\/+$/, '')] : null;
    if (!rule) return next();
    if (await app.locals.security.rateLimit(req, res, ...rule)) return next();
});
app.use(async (req, res, next) => {
    if (req.path !== '/api' && !req.path.startsWith('/api/') && !req.path.startsWith('/team/develop/api/')) return next();
    if (await app.locals.security.rateLimit(req, res, 'api', 120, 60)) return next();
});

// The maintenance gate (rules in lib/maintenance-gate.js): staff pages, a few harmless read-only calls and the cron
// routes stay open; every other /api route answers JSON 503 and every page answers the maintenance page.
const maintenanceGate = createMaintenanceGate({
    getSettings: () => app.locals.portalStore.getSystemSettings(),
    renderErrorPage
});
app.locals.maintenanceGate = maintenanceGate;
app.use(maintenanceGate);

// 3. Page handler. pages/*.jsx are compiled once (see lib/page-renderer.js) and then reused.
const pageRenderer = createPageRenderer({ rootDir: __dirname });
const handleJsxPage = async (pageName, req, res, next) => {
    try {
        const handler = await pageRenderer.load(pageName);
        if (!handler) return next();
        return await handler(req, res);
    } catch (error) {
        console.error(`[${req.id}] Server Error in .jsx file:`, error);
        if (res.headersSent) return;
        return res.status(500).send(IS_PRODUCTION ? renderErrorPage(500, req.id) : 'Server Error in .jsx file: ' + error.message);
    }
};

app.all('/account/:action?', async (req, res, next) => {
    await handleJsxPage('account', req, res, next);
});

// JSON API (api/). Registered before the pages so /api/... and /team/.../api/... never reach the page router.
registerTeamChat(app, { renderPage: handleJsxPage });
registerTranslatorTeam(app, { renderPage: handleJsxPage });
registerApi(app, { renderPage: handleJsxPage });
// Support team workspace pages: /team (lib/team.js)
registerTeam(app, { renderPage: handleJsxPage });
registerManagementTeam(app, { renderPage: handleJsxPage });
registerModeratorTeam(app, { renderPage: handleJsxPage });
registerLecturerTeam(app, { renderPage: handleJsxPage });

app.post('/team/admin/announcements', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.dashboard.use')) return res.redirect(302, '/team/admin/login');
        await store.initialize();
        const actor = await adminUsername(store) || 'admin';
        const { message, messageType } = await runAnnouncementAction(store, req.body, actor);
        await recordAdminAudit(store, 'announcements', req.body, { message, messageType }, actor);
        return res.redirect(303, '/team/admin/announcements?' + new URLSearchParams({ done: message, type: messageType === 'error' ? 'error' : 'success' }).toString());
    } catch (error) {
        console.error('Admin announcement update failed:', error);
        return res.redirect(303, '/team/admin/announcements?' + new URLSearchParams({ done: 'The announcement could not be saved.', type: 'error' }).toString());
    }
});

app.post('/team/develop/settings', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        const developer = await app.locals.developerAuth.require(req, res, { capability: 'developer.settings.manage' });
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
        maintenanceGate.clearCache();
        return res.redirect(303, '/team/develop/dashboard?saved=1');
    } catch (error) {
        console.error('Developer settings update failed:', error);
        return res.status(503).send(renderErrorPage(503, req.id, { message: 'Developer settings could not be saved. Please try again in a moment.' }));
    }
});

app.all('/team/develop/:action?', async (req, res, next) => {
    const action = req.params.action || 'index';
    const pages = {
        dashboard: 'team/develop/dashboard',
        security: 'team/develop/security',
        hall: 'team/develop/hall',
        accounts: 'team/develop/accounts',
        account: 'team/develop/account',
        database: 'team/develop/database',
        console: 'team/develop/console',
        system: 'team/develop/system',
        collaboration: 'team/collaboration',
        index: 'team/develop/login',
        login: 'team/develop/login',
        logout: 'team/develop/login'
    };
    if (!pages[action]) return res.status(404).send('Developer page not found.');
    req.params.action = action;
    return await handleJsxPage(pages[action], req, res, next);
});

app.post('/team/admin/account-limit', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.dashboard.use')) return res.redirect(302, '/team/admin/login');
        try {
            await store.updateAdminUserLimit(req.body?.limit, await adminUsername(req.app.locals.portalStore));
            return res.redirect(303, '/team/admin/student-settings?limit=saved');
        } catch (error) {
            if (error.code === 'PORTAL_DEVELOPER_LIMIT_LOCKED') return res.redirect(303, '/team/admin/student-settings?limit=locked');
            if (error instanceof TypeError) return res.redirect(303, '/team/admin/student-settings?limit=invalid');
            throw error;
        }
    } catch (error) {
        console.error('Admin account limit update failed:', error);
        return res.status(503).send(renderErrorPage(503, req.id, { message: 'The account limit could not be saved. Please try again in a moment.' }));
    }
});

app.post('/team/admin/notifications', async (req, res) => {
    try {
        const store = app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.dashboard.use')) return res.redirect(302, '/team/admin/login');
        await store.markNotificationsRead('admin');
        // The bell panel marks them read with fetch; the old form still redirects.
        if (req.get('X-Requested-With') === 'fetch') return res.json({ ok: true });
        return res.redirect(303, req.body?.back === 'announcements' ? '/team/admin/announcements' : '/team/admin/dashboard');
    } catch (error) {
        console.error('Admin notification update failed:', error);
        return res.status(503).send(renderErrorPage(503, req.id, { message: 'Notifications could not be updated. Please try again in a moment.' }));
    }
});

// Sign-in is checked BEFORE the upload is read, so strangers cannot make the server parse spreadsheets.
app.post('/team/admin/import/preview', async (req, res, next) => {
    try {
        if (!await adminMay(req, app.locals.portalStore, 'admin.resources.add')) {
            return res.status(403).json({ error: 'You do not have permission to preview resource imports.' });
        }
        return next();
    } catch (error) { return next(error); }
}, bulkUpload.single('file'), async (req, res, next) => {
    try {
        res.setHeader('Cache-Control', 'no-store');
        if (!req.file || req.file.size > 5 * 1024 * 1024) {
            return res.status(400).json({ error: 'Choose a file up to 5 MB to preview.' });
        }
        const matrix = await readBulkMatrix(req.file);
        if (matrix.length < 2) return res.status(422).json({ error: 'No resource rows could be read from this file.' });
        return res.json({ matrix, tooManyRows: matrix.length > BULK_MAX_ROWS + 1 });
    } catch (error) { return next(error); }
});

app.post(['/team/admin/submit', '/team/admin/import', '/team/resource-studio/create', '/team/resource-studio/import'], async (req, res, next) => {
    try {
        if (!await adminMay(req, app.locals.portalStore, 'admin.resources.add')) return res.redirect(302, '/team/admin/login');
        return next();
    } catch (error) { return next(error); }
}, bulkUpload.single('file'), async (req, res, next) => {
    const parsedBulk = await parseBulkRows(req.file);
    req.bulkRows = parsedBulk.rows;
    req.bulkTooManyRows = parsedBulk.tooManyRows;
    if (req.path.endsWith('/import')) req.resourceTab = 'import';
    if (req.path.startsWith('/team/resource-studio/')) return next();
    await handleJsxPage('team/admin/submit', req, res, next);
});

// Progress of a running link check (the Resource links page asks every few seconds while it runs).
app.get('/team/admin/link-check-status', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
        if (!await adminMay(req, app.locals.portalStore, 'admin.settings.manage')) return res.status(401).json({ error: 'Sign in again.' });
        return res.json(app.locals.linkCheckJob.status());
    } catch (error) {
        console.error('Link check status failed:', error);
        return res.status(503).json({ error: 'Progress is not available right now.' });
    }
});

registerResourceStudio(app, handleJsxPage);
registerThemeStudio(app);

app.all('/team/admin/:action?', async (req, res, next) => {
    const action = req.params.action || 'index';
    if (action === 'translator') {
        const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
        return res.redirect(308, '/team/admin/translations' + query);
    }
    const pages = {
        dashboard: 'team/admin/dashboard',
        users: 'team/admin/users',
        'student-settings': 'team/admin/student-settings',
        'link-reports': 'team/admin/link-reports',
        'student-import': 'team/admin/student-import',
        announcements: 'team/admin/announcements',
        trash: 'team/admin/trash',
        'special-days': 'team/admin/special-days',
        audit: 'team/admin/audit',
        representatives: 'team/admin/representatives',
        lecturers: 'team/admin/lecturers',
        translators: 'team/admin/translators',
        'translator-messages': 'team/admin/translator-messages',
        'translation-review': 'team/admin/translation-review',
        'support-staff': 'team/admin/support-staff',
        managers: 'team/admin/managers',
        'moderator-escalations': 'team/admin/moderator-escalations',
        storage: 'team/admin/storage',
        system: 'team/admin/system',
        sessions: 'team/admin/sessions',
        account: 'team/admin/account',
        translations: 'team/admin/translations',
        submit: 'team/admin/submit',
        import: 'team/admin/submit',
        settings: 'team/admin/settings',
        'campus-requests': 'team/admin/settings',
        organization: 'team/admin/settings',
        universities: 'team/admin/settings',
        faculties: 'team/admin/settings',
        departments: 'team/admin/settings',
        degrees: 'team/admin/settings',
        categories: 'team/admin/settings',
        links: 'team/admin/settings',
        site: 'team/admin/site',
        support: 'team/admin/support',
        'chat-control': 'team/admin/chat-control',
        handoffs: 'team/admin/handoffs',
        collaboration: 'team/collaboration',
        login: 'team/admin/login',
        logout: 'team/admin/login'
    };
    const pageName = action === 'index'
        ? 'team/admin/login'
        : pages[action];
    if (!pageName) return res.status(404).send('Admin page not found.');
    if (action === 'import') req.resourceTab = 'import';
    if (action === 'settings' && req.method === 'GET') return res.redirect(302, '/team/admin/organization'); // the old address: one page per job now
    await handleJsxPage(pageName, req, res, next);
});

app.all('/submit', async (req, res, next) => {
    if (req.method === 'GET') return res.redirect(302, '/team/admin/submit');
    req.params.action = 'submit';
    await handleJsxPage('team/admin/submit', req, res, next);
});

app.all('/login', async (req, res, next) => {
    await handleJsxPage('login', req, res, next);
});

// Adds ?v=<hash of the file> to /css/*.css and /js/*.js links (see the static middleware above).
const assetVersions = new Map();
function assetVersion(urlPath) {
    const cached = assetVersions.get(urlPath);
    if (cached && IS_PRODUCTION) return cached;
    try {
        const content = fs.readFileSync(path.join(pagesDir, urlPath));
        const version = crypto.createHash('md5').update(content).update(LEGACY_ASSET_REVISION).digest('hex').slice(0, 8);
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

// Minimal RFC 4180 CSV reader (quotes, escaped quotes, line breaks inside quotes).
function parseCsv(text) {
    const rows = []; let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        if (quoted) {
            if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
            else if (ch === '"') quoted = false;
            else cell += ch;
        } else if (ch === '"') quoted = true;
        else if (ch === ',') { row.push(cell); cell = ''; }
        else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n') i += 1;
            row.push(cell); cell = ''; rows.push(row); row = [];
            if (rows.length > BULK_MAX_ROWS + 1) return rows;
        } else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
}

const BULK_MAX_ROWS = 2000;
const BULK_MAX_COLUMNS = 12;
const BULK_MAX_CELL = 2000;

// Reads .xlsx (read-excel-file, which has no known advisories) or .csv. Old binary .xls files are not supported on purpose.
async function readBulkMatrix(file) {
    if (!file?.buffer || file.size > 5 * 1024 * 1024) return [];
    try {
        const buffer = file.buffer;
        let matrix;
        if (buffer.length > 4 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
            const sheets = await readSheet(buffer);
            matrix = Array.isArray(sheets?.[0]?.data) ? sheets[0].data : Array.isArray(sheets) ? sheets : [];
        } else if (buffer.length > 4 && buffer[0] === 0xd0 && buffer[1] === 0xcf) {
            return []; // legacy .xls
        } else {
            matrix = parseCsv(buffer.toString('utf8').replace(/^\ufeff/, ''));
        }
        if (!Array.isArray(matrix) || matrix.length < 2) return [];
        const clean = value => String(value ?? '').trim().slice(0, BULK_MAX_CELL);
        return matrix.slice(0, BULK_MAX_ROWS + 2).map(row => Array.isArray(row)
            ? row.slice(0, BULK_MAX_COLUMNS).map(clean)
            : []);
    } catch (error) {
        console.error('Bulk resource file parsing failed:', error.message);
        return [];
    }
}

async function parseBulkRows(file) {
    const matrix = await readBulkMatrix(file);
    if (matrix.length < 2) return { rows: [], tooManyRows: false };
    if (matrix.length > BULK_MAX_ROWS + 1) return { rows: [], tooManyRows: true };
    try {
        const clean = value => String(value ?? '').trim().slice(0, BULK_MAX_CELL);
        const headers = matrix[0].slice(0, BULK_MAX_COLUMNS).map(value => clean(value).toLowerCase().replace(/[\s_-]+/g, ''));
        const rows = matrix.slice(1, BULK_MAX_ROWS + 1).map(cells => {
            const normalized = {};
            headers.forEach((key, index) => { if (key && !(key in normalized)) normalized[key] = clean(cells?.[index]); });
            return {
                category: normalized.category || '',
                semester: normalized.semester || '',
                title: (normalized.title || normalized.subject || '').slice(0, 160),
                linkType: normalized.linktype || normalized.type || 'default',
                label: (normalized.label || normalized.linklabel || '').slice(0, 120),
                url: normalized.url || normalized.linkurl || '',
                batch: (normalized.batch || '').slice(0, 40),
                picture: normalized.picture || normalized.subjectimageurl || normalized.image || normalized.imageurl || ''
            };
        });
        return { rows, tooManyRows: false };
    } catch (error) {
        console.error('Bulk resource row mapping failed:', error.message);
        return { rows: [], tooManyRows: false };
    }
}

// Route all remaining pages.
app.get('/:page?', async (req, res, next) => {
    let pageName = req.params.page || 'index';

    if (pageName.endsWith('.jsx')) {
        pageName = pageName.replace(/\.jsx$/, '');
    }
    // One plain page name only. %2F decodes to "/" and would otherwise reach pages/team/... without its router (and its sign-in check).
    if (!/^[a-z0-9-]{1,40}$/i.test(pageName)) return next();

    await handleJsxPage(pageName, req, res, next);
});

// 4. Render a custom 404 page for missing routes.
app.use((req, res) => {
    res.status(404).send(renderErrorPage(404, req.id));
});

const startServer = (port = DEFAULT_PORT, attempts = 0) => {
    const server = app.listen(port, () => {
        console.log('Server running on http://localhost:' + port);
        pageRenderer.warmUp(); // compile every page once in the background (about 0.3 s in total) so the first visitor does not wait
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
    await autoSetupDatabase(); // development only: builds the tables of an empty database (lib/auto-setup.js)
    startServer();
    startScheduler(app); // the nightly backup and clean-up, in this process (Vercel uses its own cron instead; lib/scheduler.js)
} else {
    pageRenderer.warmUp(); // same on a cold start of a serverless instance; a request for a page still being compiled waits for that one compile
}

export default app;
