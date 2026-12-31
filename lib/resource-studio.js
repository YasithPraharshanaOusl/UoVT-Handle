import { adminHead, adminTopbar } from './admin-layout.js';
import { icon, navigation, brand } from './admin-ui.js';
import { adminMay } from './admin-auth.js';
import { studioStats } from './resource-studio-stats.js';
import { coverPage } from './resource-covers-page.js';
import { accessPage } from './resource-access-page.js';
import { escapeHtml } from './html.js';

const root = '/team/resource-studio';
const sections = [
    ['overview', '', 'Overview', 'dashboard', 'Manage academic resources in one workspace.'],
    ['submit', 'create', 'Add resource', 'plus', 'Create a resource and configure student access.'],
    ['submit', 'import', 'Bulk import', 'database', 'Validate and import multiple resource links.'],
    ['links', 'library', 'Library', 'link', 'Search, edit and maintain existing links.'],
    ['organization', 'organisation', 'Organisation', 'building', 'Manage universities, faculties, departments and degrees.'],
    ['categories', 'categories', 'Document categories', 'folder', 'Manage category names, icons and order.'],
    ['covers', 'covers', 'Covers', 'folder', 'Find missing cover pictures and generate them.'],
    ['access', 'access', 'Academic access', 'building', 'Plan shared resources across universities, campuses, degrees and semesters.']
];
const aliases = { submit:'create', import:'import', links:'library', organization:'organisation', categories:'categories', universities:'universities', faculties:'faculties', departments:'departments', degrees:'degrees', 'campus-requests':'campus-requests' };
export function studioAddress(url) {
    return typeof url === 'string' ? url.replace(/^\/team\/admin\/([a-z-]+)(?=[?#]|$)/, (match,key) => Object.hasOwn(aliases,key) ? root + '/' + aliases[key] : match) : url;
}
const href = slug => root + (slug ? '/' + slug : '');
function studioNav(slug) {
    return '<div class="admin-nav-group"><p class="admin-nav-label">Resource Studio</p>' + sections.map(([id, key, label, symbol]) =>
        '<a href="' + href(key) + '" title="' + escapeHtml(label) + '"' + (key === slug ? ' class="active" aria-current="page"' : '') + '>' + icon(symbol,16) + '<span>' + escapeHtml(label) + '</span></a>').join('') +
        '</div><div class="admin-nav-group"><a href="/team/admin/dashboard">' + icon('dashboard',18) + '<span>Back to Admin</span></a></div>';
}

function studioToolbar(slug) {
    const tabs = [['','Overview'],['library','Library'],['access','Academic access'],['covers','Covers']];
    return '<section class="rs-workspace-toolbar" aria-label="Resource Studio tools"><nav aria-label="Studio views">' + tabs.map(([key,label]) => '<a href="' + href(key) + '"' + (slug === key ? ' aria-current="page"' : '') + '>' + escapeHtml(label) + '</a>').join('') + '</nav><form method="GET" action="' + href('library') + '"><input type="search" name="resourceSearch" maxlength="100" placeholder="Search resources" aria-label="Search resources"><button type="submit" class="admin-secondary-button">' + icon('search',16) + ' Search</button></form><div class="rs-workspace-actions"><a class="admin-secondary-button" href="' + href('library') + '">Filters</a><a class="admin-button" href="' + href('create') + '">' + icon('plus',16) + ' New resource</a></div></section>';
}

function studioShell(html, slug, active) {
    return html.replace('</head>', '<style>.rs-studio-shell .admin-sidebar-nav a{gap:.65rem;min-height:36px;padding-block:.45rem}.rs-studio-shell .admin-sidebar-nav a svg{width:16px;height:16px;flex-shrink:0}.rs-studio-shell .admin-sidebar-nav .admin-nav-label{margin-block:.6rem .4rem}.rs-studio-shell .admin-sidebar-nav a.active{background:var(--t-surface-soft,transparent);color:var(--t-accent,inherit);box-shadow:inset 3px 0 var(--t-accent,currentColor)}.rs-studio-shell .admin-sidebar-nav a:focus-visible{outline:2px solid var(--t-accent,currentColor);outline-offset:-2px}.rs-rail-toggle{display:none}@media(min-width:1101px){.rs-studio-shell .rs-rail-toggle{display:flex;align-items:center;justify-content:center;width:100%;min-height:40px;margin-bottom:.5rem;border:1px solid var(--t-border);border-radius:var(--r-md);background:var(--t-surface);color:var(--t-text);cursor:pointer}.rs-studio-shell.rs-rail-collapsed .admin-sidebar{width:64px;padding-inline:8px}.rs-studio-shell.rs-rail-collapsed .admin-sidebar-header,.rs-studio-shell.rs-rail-collapsed .admin-find,.rs-studio-shell.rs-rail-collapsed .admin-nav-label{display:none}.rs-studio-shell.rs-rail-collapsed .admin-sidebar-nav a{justify-content:center;padding-inline:0;min-height:44px}.rs-studio-shell.rs-rail-collapsed .admin-sidebar-nav a span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.rs-studio-shell.rs-rail-collapsed #admin-main.admin-container{margin-left:80px;width:calc(100% - 96px)}}.rs-workspace-toolbar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:.65rem;padding:.65rem;margin-block:0 1rem;border:1px solid var(--t-border);border-radius:var(--r-md);background:var(--t-surface)}.rs-workspace-toolbar nav,.rs-workspace-toolbar form,.rs-workspace-actions{display:flex;align-items:center;flex-wrap:wrap;gap:.4rem;margin:0}.rs-workspace-toolbar nav a{padding:.4rem .65rem;color:var(--t-text);border-radius:var(--r-sm);text-decoration:none}.rs-workspace-toolbar nav a[aria-current=page]{background:var(--t-soft);color:var(--t-accent-dark)}.rs-workspace-toolbar input[type=search]{min-width:0;width:min(13rem,100%);margin:0}.rs-workspace-toolbar a:focus-visible{outline:2px solid var(--t-accent);outline-offset:2px}@media(max-width:720px){.rs-workspace-toolbar form{flex:1 1 100%}.rs-workspace-toolbar input[type=search]{flex:1;width:0}.rs-workspace-toolbar nav{flex:1 1 100%}}</style></head>')
        .replace(/<body(?=[\s>])([^>]*)>/i, (tag, attrs) => /\bclass=["']/.test(attrs) ? tag.replace(/(\bclass=["'])/, '$1rs-studio-shell ') : '<body class="rs-studio-shell"' + attrs + '>')
        .replace('<nav class="admin-sidebar-nav"', '<button type="button" class="rs-rail-toggle" aria-controls="admin-sidebar" aria-expanded="true" aria-label="Collapse Studio navigation" title="Collapse Studio navigation">' + icon('menu',16) + '</button><nav class="admin-sidebar-nav"')
        .replace('</body>', `<script>(()=>{const button=document.querySelector('.rs-rail-toggle');if(!button)return;const key='ullms-studio-rail';function set(collapsed){document.body.classList.toggle('rs-rail-collapsed',collapsed);button.setAttribute('aria-expanded',String(!collapsed));button.setAttribute('aria-label',collapsed?'Expand Studio navigation':'Collapse Studio navigation');button.title=button.getAttribute('aria-label');}let collapsed=false;try{collapsed=sessionStorage.getItem(key)==='1'}catch{}set(collapsed);button.addEventListener('click',()=>{collapsed=!collapsed;set(collapsed);try{sessionStorage.setItem(key,collapsed?'1':'0')}catch{}});})();</script></body>`)
        .replace(/<main\b[^>]*\bid="admin-main"[^>]*>/i, tag => tag + studioToolbar(slug))
        .replace(navigation(active), studioNav(['universities','faculties','departments','degrees','campus-requests'].includes(slug) ? 'organisation' : slug))
        .replace(/((?:href|action)=["'])(\/team\/admin\/[a-z-]+)(?=[?#"'])/g, (match,prefix,url) => prefix + studioAddress(url))
        .replace('aria-label="Admin sections"', 'aria-label="Resource Studio sections"')
        .replace('aria-label="Admin pages"', 'aria-label="Resource Studio pages"')
        .replace('Admin navigation</span>', 'Resource Studio</span>')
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
            if (slug === 'access' || slug === 'covers') {
                if (!['GET','HEAD','POST'].includes(req.method)) return res.sendStatus(405);
                const page = slug === 'access' ? await accessPage(req) : await coverPage(req);
                return page.redirect ? res.redirect(303, page.redirect) : res.send(studioShell(page.html, slug, 'dashboard'));
            }
            if (!slug) {
                if (req.method !== 'GET' && req.method !== 'HEAD') return res.sendStatus(405);
                return res.send(studioShell(overviewPage().replace('</main>', await studioStats(store) + '</main>'), '', 'dashboard'));
            }
            const send = res.send.bind(res);
            res.send = body => send(typeof body === 'string' && body.includes('</body>') ? studioShell(body,slug,section[0]) : body);
            const redirect = res.redirect.bind(res);
            res.redirect = (...args) => redirect(...args.map(studioAddress));
            req.params.action = ['universities','faculties','departments','degrees','campus-requests'].includes(slug) ? slug : section[0];
            if (slug === 'import') req.resourceTab = 'import';
            return await renderPage(section[0] === 'submit' ? 'team/admin/submit' : 'team/admin/settings',req,res,next);
        } catch (error) { return next(error); }
    });
}

function overviewPage() {
    const groups = [
        ['Create and manage', 'Add learning materials and maintain the resource library.', ['create','import','library','covers']],
        ['Academic organisation', 'Manage the existing academic structure and document categories.', ['organisation','categories','access']]
    ];
    const content = groups.map(([title,description,keys]) => '<section class="rs-section"><h2>' + escapeHtml(title) + '</h2><p>' + escapeHtml(description) + '</p><div class="rs-grid">' + keys.map(key => {
        const [,slug,label,symbol,detail] = sections.find(row => row[1] === key);
        return '<a class="rs-card" href="' + href(slug) + '"><span class="rs-card-icon">' + icon(symbol,22) + '</span><strong>' + escapeHtml(label) + '</strong><span>' + escapeHtml(detail) + '</span><span class="rs-card-link">Open workspace ' + icon('arrow-right',16) + '</span></a>';
    }).join('') + '</div></section>').join('');
    return '<!doctype html><html lang="en"><head>' + adminHead('Resource Studio') + '<link rel="stylesheet" href="/css/resource-studio.css"></head><body>' + adminTopbar('dashboard') + '<main id="admin-main" tabindex="-1" class="admin-container rs-overview"><header class="rs-hero"><div><p>ACADEMIC RESOURCE MANAGEMENT</p><h1>Resource Studio</h1><p>Create, organise and maintain learning resources in one workspace.</p></div><a class="admin-button" href="' + href('create') + '">' + icon('plus',18) + ' Add resource</a></header>' + content + '<section class="rs-section rs-note"><h2>Academic access</h2><p>Existing university, faculty, department and degree access is retained. ' + (process.env.RESOURCE_PLACEMENTS === 'on' ? 'You can add semester placements for individual degrees.' : 'Custom semester placements are switched off.') + '</p><a href="' + href('access') + '">View access mapping</a></section></main></body></html>';
}
