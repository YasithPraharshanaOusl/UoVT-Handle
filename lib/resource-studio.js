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
    ['categories', 'categories', 'Document categories', 'folder', 'Manage category names, icons and order.']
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
            if (!slug) {
                if (req.method !== 'GET' && req.method !== 'HEAD') return res.sendStatus(405);
                const cards = sections.slice(1).map(([,key,label,symbol,description]) => '<a class="rs-card" href="' + href(key) + '">' + icon(symbol,24) + '<strong>' + escapeHtml(label) + '</strong><span>' + escapeHtml(description) + '</span></a>').join('');
                return res.send(studioShell('<!doctype html><html lang="en"><head>' + adminHead('Resource Studio') + '<link rel="stylesheet" href="/css/resource-studio.css"></head><body>' + adminTopbar('dashboard') + '<main id="admin-main" tabindex="-1" class="admin-container rs-overview"><header><p>ACADEMIC RESOURCE MANAGEMENT</p><h1>Resource Studio</h1><p>Create, organise and maintain learning resources. Configure Access by academic group when adding or editing a resource.</p></header><div class="rs-grid">' + cards + '</div></main></body></html>', '', 'dashboard'));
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
