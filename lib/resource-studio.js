import { adminHead, adminTopbar } from './admin-layout.js';
import { icon, navigation, brand } from './admin-ui.js';
import { adminMay } from './admin-auth.js';
import { escapeHtml } from './html.js';

const root = '/team/resource-studio';
const sections = [
    ['overview', '', 'Overview', 'dashboard', 'Manage academic resources in one workspace.'],
    ['submit', 'create', 'Add resource', 'plus', 'Create a resource and configure student access.'],
    ['submit', 'import', 'Bulk import', 'database', 'Validate and import multiple resource links.'],
    ['links', 'library', 'Resource library', 'link', 'Search, edit and maintain existing links.'],
    ['organization', 'organisation', 'Organisation', 'building', 'Manage universities, faculties, departments and degrees.'],
    ['categories', 'categories', 'Document categories', 'folder', 'Manage category names, icons and order.'],
    ['access', 'access', 'Access mapping', 'building', 'Plan shared resources across universities, campuses, degrees and semesters.']
];
const aliases = { submit:'create', import:'import', links:'library', organization:'organisation', categories:'categories', universities:'universities', faculties:'faculties', departments:'departments', degrees:'degrees', 'campus-requests':'campus-requests' };
export function studioAddress(url) {
    return typeof url === 'string' ? url.replace(/^\/team\/admin\/([a-z-]+)(?=[?#]|$)/, (match,key) => Object.hasOwn(aliases,key) ? root + '/' + aliases[key] : match) : url;
}
const href = slug => root + (slug ? '/' + slug : '');
function studioNav(slug) {
    return '<div class="admin-nav-group"><p class="admin-nav-label">Resource Studio</p>' + sections.map(([id, key, label, symbol]) =>
        '<a href="' + href(key) + '"' + (key === slug ? ' class="active" aria-current="page"' : '') + '>' + icon(symbol,18) + '<span>' + escapeHtml(label) + '</span></a>').join('') +
        '</div><div class="admin-nav-group"><a href="/team/admin/dashboard">' + icon('dashboard',18) + '<span>Back to Admin</span></a></div>';
}
function studioShell(html, slug, active) {
    return html.replace(navigation(active), studioNav(['universities','faculties','departments','degrees','campus-requests'].includes(slug) ? 'organisation' : slug))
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
            if (slug === 'access') {
                if (req.method !== 'GET' && req.method !== 'HEAD') return res.sendStatus(405);
                return res.send(studioShell(accessDesignPage(), slug, 'dashboard'));
            }
            if (!slug) {
                if (req.method !== 'GET' && req.method !== 'HEAD') return res.sendStatus(405);
                return res.send(studioShell(overviewPage(), '', 'dashboard'));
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

function accessDesignPage() {
    return '<!doctype html><html lang="en"><head>' + adminHead('Access mapping') + '<link rel="stylesheet" href="/css/resource-studio.css"></head><body>' + adminTopbar('dashboard') +
        '<main id="admin-main" tabindex="-1" class="admin-container rs-overview"><header><p>RESOURCE STUDIO / ACCESS</p><h1>Academic access mapping</h1><p>One resource, multiple academic placements.</p></header>' +
        '<section class="rs-card"><strong>Design preview — not saved</strong><span>Existing university, faculty, department and degree access remains unchanged. Custom academic placements are a planned extension; this preview does not grant or change access.</span></section>' +
        '<section class="rs-card"><h2>Existing access</h2><p>Use the current resource editor for whole universities, faculties, departments or selected degrees. No existing academic records need to be renamed or recreated.</p><a href="/team/resource-studio/create">Configure existing access</a><a href="/team/resource-studio/library">Edit existing resource access</a></section><section class="rs-card"><h2>Custom academic mapping — example</h2><strong>Engineering Mathematics — Lecture 01</strong><p>Example academic placements</p><div style="overflow-x:auto"><table><thead><tr><th>University</th><th>Campus</th><th>Degree</th><th>Semester</th><th>Module</th></tr></thead><tbody><tr><td>University A</td><td>Campus A</td><td>Building Services</td><td>1</td><td>BST1101</td></tr><tr><td>University A</td><td>Campus B</td><td>Mechanical Engineering</td><td>2</td><td>ME2102</td></tr><tr><td>University B</td><td>Campus C</td><td>Civil Engineering</td><td>3</td><td>CE3101</td></tr></tbody></table></div><p>Each placement will reference the existing academic hierarchy and specify its own subject and term. Campus names are illustrative; no new campus hierarchy is required by this design. Removing a placement must not delete the shared resource.</p><a href="/team/resource-studio/create">Open current resource editor</a></section></main></body></html>';
}

function overviewPage() {
    const groups = [
        ['Create and manage', 'Add learning materials and maintain the resource library.', ['create','import','library']],
        ['Academic organisation', 'Manage the existing academic structure and document categories.', ['organisation','categories','access']]
    ];
    const content = groups.map(([title,description,keys]) => '<section class="rs-section"><h2>' + escapeHtml(title) + '</h2><p>' + escapeHtml(description) + '</p><div class="rs-grid">' + keys.map(key => {
        const [,slug,label,symbol,detail] = sections.find(row => row[1] === key);
        return '<a class="rs-card" href="' + href(slug) + '"><span class="rs-card-icon">' + icon(symbol,22) + '</span><strong>' + escapeHtml(label) + '</strong><span>' + escapeHtml(detail) + '</span><span class="rs-card-link">Open workspace ' + icon('arrow-right',16) + '</span></a>';
    }).join('') + '</div></section>').join('');
    return '<!doctype html><html lang="en"><head>' + adminHead('Resource Studio') + '<link rel="stylesheet" href="/css/resource-studio.css"></head><body>' + adminTopbar('dashboard') + '<main id="admin-main" tabindex="-1" class="admin-container rs-overview"><header class="rs-hero"><div><p>ACADEMIC RESOURCE MANAGEMENT</p><h1>Resource Studio</h1><p>Create, organise and maintain learning resources in one workspace.</p></div><a class="admin-button" href="' + href('create') + '">' + icon('plus',18) + ' Add resource</a></header>' + content + '<section class="rs-section rs-note"><h2>Academic access</h2><p>Existing university, faculty, department and degree access is retained. Custom semester placements are currently a design preview.</p><a href="' + href('access') + '">View access mapping</a></section></main></body></html>';
}
