import { escapeHtml } from './html.js';
import { visibleToStudentSql } from './resource-scope.js';

const text = value => (typeof value === 'string' ? value.trim().slice(0, 80) : '');

export function filterShared(rows, query = {}) {
    const university = text(query.university), category = text(query.category), q = text(query.q).toLowerCase();
    return rows.filter(row => (!university || row.universities.some(item => String(item.id) === university))
        && (!category || row.category === category)
        && (!q || `${row.subject_title} ${row.link_label}`.toLowerCase().includes(q)));
}

export function renderShared(rows, query = {}) {
    const menu = (name, label, all, pairs) => `<label>${label} <select name="${name}"><option value="">${all}</option>${[...new Map(pairs)]
        .map(([value, shown]) => `<option value="${escapeHtml(String(value))}"${text(query[name]) === String(value) ? ' selected' : ''}>${escapeHtml(shown)}</option>`).join('')}</select></label>`;
    const items = filterShared(rows, query).map(row => `<li><strong>${escapeHtml(row.subject_title)}</strong>
        <small>${escapeHtml(row.category_label)} · ${escapeHtml(row.universities.map(item => item.name).join(', ') || 'Everyone')}</small>
        ${String(row.link_url).startsWith('https://') ? `<a href="${escapeHtml(row.link_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(row.link_label)}</a>` : ''}</li>`).join('');
    return `<section class="dash-panel"><form class="public-filters" method="get" action="/account/public" role="search">
        ${menu('university', 'University / Campus', 'All universities', rows.flatMap(row => row.universities.map(item => [String(item.id), item.name])))}
        ${menu('category', 'Category', 'All categories', rows.map(row => [row.category, row.category_label]))}
        <label>Subject or keyword <input type="search" name="q" maxlength="80" value="${escapeHtml(text(query.q))}"></label>
        <button type="submit">Filter</button></form>
        ${items ? `<ul class="public-list">${items}</ul>` : '<p>No shared resources match.</p>'}</section>`;
}

    export async function querySharedResources(pool, departmentId, degreeCourseId = null) {
        const found = await pool.query(`SELECT resource.id, resource.category, category.label AS category_label,
                    resource.subject_title, resource.link_label, resource.link_url
             FROM portal_resources AS resource
             JOIN portal_resource_categories AS category ON category.slug = resource.category AND category.active = TRUE
            WHERE resource.active = TRUE AND ${visibleToStudentSql('resource', '$1', '$2')}
              AND (resource.visible_to_all_departments = TRUE OR (SELECT COUNT(DISTINCT shared.university_id)
                   FROM portal_resource_scopes AS shared WHERE shared.resource_id = resource.id) >= 2)
            ORDER BY LOWER(resource.subject_title), resource.id`, [departmentId, degreeCourseId]);
        const scopes = await pool.query(`SELECT scope.resource_id, university.id, university.name
             FROM portal_resource_scopes AS scope JOIN portal_universities AS university ON university.id = scope.university_id
            ORDER BY university.name`);
        return found.rows.map(row => ({ ...row, universities: scopes.rows.filter(item => String(item.resource_id) === String(row.id)) }));
    }

export async function handlePublic(req, res, store, { getSessionUsername, isStudentProfileComplete, renderStudentSidebar, pageTitle }) {
    if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
    const username = await getSessionUsername(req, store);
    if (!username) return res.redirect(302, '/account/login');
    const profile = await store.getStudentProfile(username);
    if (!isStudentProfileComplete(profile)) return res.redirect(302, '/account/complete-profile');
    res.setHeader('Cache-Control', 'private, no-store');
    const rows = await store.getSharedResources(profile.department_id, profile.degree_course_id);
    const shell = String(req.app.locals.appVersion || 'dev') + '-' + String(profile.username || username);
    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex">
    <title>${pageTitle('Public resources')}</title>
    <link href="/css/global.css" rel="stylesheet"><link href="/css/account.css" rel="stylesheet"><link href="/css/portal-menu.css" rel="stylesheet"><link href="/css/dashboard-calm.css" rel="stylesheet"><link href="/css/student-responsive.css" rel="stylesheet"><link href="/css/public-resources.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <div class="main-layout">
        ${renderStudentSidebar({ active: 'public', semester: profile.current_semester || 1, shell })}
        <main class="content portal-content">
            <section class="account-hero"><h1>Public resources</h1><p>Shared with everyone, or between universities.</p></section>
            ${renderShared(rows, req.query)}
        </main>
    </div>
    <footer.comp></footer.comp>
    <script src="/js/portal-menu.js" defer></script>
</body>
</html>`);
}

