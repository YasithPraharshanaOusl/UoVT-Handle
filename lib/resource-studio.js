import { adminHead, adminTopbar } from './admin-layout.js';
import { icon, navigation, brand } from './admin-ui.js';
import { adminMay } from './admin-auth.js';
import { serveComposer } from './studio-create.js';
import { analyticsPage } from './resource-studio-analytics.js';
import { studioStats } from './resource-studio-stats.js';
import { coverPage } from './resource-covers-page.js';
import { accessPage } from './resource-access-page.js';
import { escapeHtml } from './html.js';

const root = '/team/resource-studio';
const sections = [
    ['overview', '', 'Overview', 'dashboard', 'Manage academic resources in one workspace.'],
    ['submit', 'create', 'Add resource', 'plus', 'Choose access, add a link and preview the student card.'],
    ['submit', 'import', 'Bulk import', 'database', 'Validate and import multiple resource links.'],
    ['links', 'library', 'Library', 'link', 'Search, edit and maintain existing links.'],
    ['links', 'reports', 'Reports', 'inbox', 'Review reported links and notify the students who reported them.'],
    ['dashboard', 'analytics', 'Analytics', 'activity', 'Explore link clicks and resource usage over time.'],
    ['organization', 'organisation', 'Organisation', 'building', 'Manage universities, faculties, departments and degrees.'],
    ['categories', 'categories', 'Document categories', 'folder', 'Manage category names, icons and order.'],
    ['covers', 'covers', 'Covers', 'layers', 'Find missing cover pictures and generate them.'],
    ['access', 'access', 'Academic access', 'key', 'Plan shared resources across universities, faculties, departments, degrees and semesters.']
];
const aliases = { 'link-reports':'reports', submit:'create', import:'import', links:'library', organization:'organisation', categories:'categories', universities:'universities', faculties:'faculties', departments:'departments', degrees:'degrees', 'campus-requests':'campus-requests' };
export function studioAddress(url) {
    return typeof url === 'string' ? url.replace(/^\/team\/admin\/([a-z-]+)(?=[?#]|$)/, (match,key) => Object.hasOwn(aliases,key) ? root + '/' + aliases[key] : match) : url;
}
const href = slug => root + (slug ? '/' + slug : '');
function studioNav(slug) {
    const groups = [['', ['']], ['Resources', ['library','create','import','covers']], ['Insights', ['reports','analytics']], ['Academic', ['organisation','categories','access']]];
    return groups.map(([name, keys]) => '<div class="admin-nav-group">' +
        (name ? '<p class="admin-nav-label">' + name + '</p>' : '') +
        keys.map(key => {
            const [, , label, symbol] = sections.find(row => row[1] === key);
            return '<a href="' + href(key) + '" title="' + escapeHtml(label) + '"' + (key === slug ? ' class="active" aria-current="page"' : '') + '>' + icon(symbol,16) + '<span>' + escapeHtml(label) + '</span></a>';
        }).join('') + '</div>').join('') +
        '<div class="admin-nav-group"><a href="/team/admin/dashboard" title="Back to Admin">' + icon('dashboard',18) + '<span>Back to Admin</span></a></div>';
}

function studioShell(html, slug, active) {
    const current = ['universities','faculties','departments','degrees','campus-requests'].includes(slug) ? 'organisation' : slug;
    const rail = `<button type="button" class="rs-rail-toggle" aria-controls="admin-sidebar" aria-expanded="true" aria-label="Collapse navigation" title="Collapse navigation">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m7-11-3 3 3 3"/></svg>
    </button>`;
    const popup = slug === 'create' ? '' : `<dialog id="rs-create" aria-labelledby="rs-create-title">
        <header><h2 id="rs-create-title">Add resource</h2><button type="button" data-rs-close aria-label="Close add resource">${icon('close',20)}</button></header>
        <div class="rs-entry-status" role="status" tabindex="-1" hidden></div>
        <div class="admin-add-resource admin-form-container" data-rs-scroll></div>
        <div class="rs-entry-options" hidden><a class="admin-secondary-button" data-rs-full href="${href('create')}">Open full page</a>
            <button type="button" class="admin-secondary-button" data-rs-again hidden>+ Add another</button>
            <button type="button" class="admin-button" data-rs-close>Done</button></div>
    </dialog>`;
    return html.replace('<link rel="stylesheet" href="/css/resource-studio.css">', '')
        .replace('</head>', '<link rel="stylesheet" href="/css/resource-studio.css">' + (slug === 'library' ? '<link rel="stylesheet" href="/css/resource-studio-library.css">' : '') + '<script type="module" src="/js/resource-studio.js"></script></head>')
        .replace(/<body(?=[\s>])([^>]*)>/i, (tag, attrs) => /\bclass=["']/.test(attrs) ? tag.replace(/(\bclass=["'])/, '$1rs-studio-shell ') : '<body class="rs-studio-shell"' + attrs + '>')
        .replace(/<main\b[^>]*\bid="admin-main"[^>]*>/i, tag => tag.replace('class="', 'class="rs-' + (slug || 'home') + ' '))
        .replace('</main>', () => popup + '</main>')
        .replace(navigation(active), () => studioNav(current))
        .replace(/((?:href|action|data-done-url)=["'])(\/team\/admin\/[a-z-]+)(?=[?#"'])/g, (match,prefix,url) => prefix + studioAddress(url))
        .replace('aria-label="Admin sections"', 'aria-label="Resource Studio sections"')
        .replace('aria-label="Admin pages"', 'aria-label="Resource Studio pages"')
        .replace('Admin navigation</span>', 'Navigation</span>' + rail)
        .replace('<a class="admin-brand" href="/team/admin/dashboard">' + brand(), '<a class="admin-brand" href="' + root + '"><span>ULLMS <small>Resource Studio</small></span>');
}
export function registerResourceStudio(app, renderPage) {
    app.all('/team/resource-studio/:section?', async (req,res,next) => {
        const slug = req.params.section || '';
        const section = sections.find(row => row[1] === slug) || (['universities','faculties','departments','degrees','campus-requests'].includes(slug) ? ['organization',slug] : null);
        if (!section) return res.status(404).send('Resource Studio page not found.');
        const store = req.app.locals.portalStore;
        try {
            const capability = section[0] === 'submit' ? 'admin.resources.add' : 'admin.settings.manage';
            if (!await adminMay(req,store,capability)) return res.redirect(302,'/team/admin/login');
            // Keep the inline form, legacy templates and bulk imports on the existing handler.
            if (slug === 'create' && (
                (['GET', 'HEAD'].includes(req.method) && !req.query?.panel && !req.query?.template && req.query?.classic !== '1') ||
                (req.method === 'POST' && ['studio-create', 'check-link'].includes(req.body?.action))
            )) return await serveComposer(req, res);
            if (slug === 'access' || slug === 'covers') {
                if (!['GET','HEAD','POST'].includes(req.method)) return res.sendStatus(405);
                const page = slug === 'access' ? await accessPage(req) : await coverPage(req);
                return page.redirect ? res.redirect(303, page.redirect) : res.send(studioShell(page.html, slug, 'dashboard'));
            }
            if (slug === 'analytics') {
                if (!['GET','HEAD'].includes(req.method)) return res.sendStatus(405);
                const result = await analyticsPage(store, req.query);
                if (result.csv) return res.type('text/csv').attachment('resource-analytics.csv').send(result.csv);
                return res.status(result.status || 200).send(studioShell(result.html, slug, 'dashboard'));
            }
            if (!slug) {
                if (req.method !== 'GET' && req.method !== 'HEAD') return res.sendStatus(405);
                return res.send(studioShell(overviewPage(await studioStats(store)), '', 'dashboard'));
            }
            const send = res.send.bind(res);
            res.send = body => send(typeof body === 'string' && body.includes('</body>') ? studioShell(body,slug,section[0]) : body);
            const redirect = res.redirect.bind(res);
            res.redirect = (...args) => redirect(...args.map(studioAddress));
            req.params.action = ['universities','faculties','departments','degrees','campus-requests'].includes(slug) ? slug : section[0];
            if (slug === 'reports') return await renderPage('team/admin/link-reports',req,res,next);
            if (section[0] === 'submit') req.resourceStudio = true;
            if (slug === 'import') req.resourceTab = 'import';
            return await renderPage(section[0] === 'submit' ? 'team/admin/submit' : 'team/admin/settings',req,res,next);
        } catch (error) { return next(error); }
    });
}

function overviewPage(stats) {
    const groups = [
        ['Create and manage', 'Add learning materials and maintain the resource library.', ['library','create','import','covers']],
        ['Insights', 'Check student reports and resource usage.', ['reports','analytics']],
        ['Academic organisation', 'Manage the existing academic structure and document categories.', ['organisation','categories','access']]
    ];
    const content = groups.map(([title,description,keys]) => '<section class="rs-section"><h2>' + escapeHtml(title) + '</h2><p>' + escapeHtml(description) + '</p><div class="rs-grid">' + keys.map(key => {
        const [,slug,label,symbol,detail] = sections.find(row => row[1] === key);
        return '<a class="rs-card" href="' + href(slug) + '"><span class="rs-card-icon">' + icon(symbol,22) + '</span><strong>' + escapeHtml(label) + '</strong><span>' + escapeHtml(detail) + '</span><span class="rs-card-link" aria-hidden="true">↗</span></a>';
    }).join('') + '</div></section>').join('');
    return '<!doctype html><html lang="en"><head>' + adminHead('Resource Studio') + '<link rel="stylesheet" href="/css/resource-studio.css"></head><body>' + adminTopbar('dashboard') + '<main id="admin-main" tabindex="-1" class="admin-container rs-overview"><header class="rs-hero"><div><h1>Resource Studio</h1><p>Create, organise and maintain learning resources in one workspace.</p></div><form action="' + href('library') + '" class="rs-quick-search"><input type="search" name="resourceSearch" maxlength="100" aria-label="Search resources" placeholder="Search resources"><button class="admin-secondary-button" aria-label="Search library">' + icon('search',18) + '</button></form></header>' + stats + content + '<section class="rs-section rs-note"><h2>Academic access</h2><p>Existing university, faculty, department and degree access is retained. ' + (process.env.RESOURCE_PLACEMENTS === 'on' ? 'You can add semester placements for individual degrees.' : 'Custom semester placements are switched off.') + '</p><a href="' + href('access') + '">View access mapping</a></section></main></body></html>';
}
