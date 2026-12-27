// The student "Public resources" page (/account/public): links shared with everyone, or between universities.
// Everything here is plain functions (no database, no request) except querySharedResources and handlePublic at the bottom,
// so the filtering, sorting, grouping and the HTML can be tested on their own.
// The page works without JavaScript (a normal GET form and normal links). pages/js/public-page.js adds: filters that apply
// when a menu changes, Pin, Copy link and Report (the same /api calls the library uses).
import { escapeHtml } from './html.js';
import { renderCategoryIcon } from './category-icons.js';
const publicIcon = (key, size = 16) => renderCategoryIcon({ icon_type: 'library', icon_value: key }, { size });
import { visibleToStudentSql } from './resource-scope.js';

const text = value => (typeof value === 'string' ? value.trim().slice(0, 80) : '');
const DAY = 24 * 60 * 60 * 1000;
export const NEW_DAYS = 14;
export const SORTS = { az: 'A to Z', newest: 'Newest first' };

/** The filters the page understands, cleaned: three texts and a sort that is always one of SORTS. */
export function readFilters(query = {}) {
    const sort = text(query.sort);
    return { university: text(query.university), category: text(query.category), q: text(query.q), sort: Object.hasOwn(SORTS, sort) ? sort : 'az' };
}

export function filterShared(rows, query = {}) {
    const { university, category } = readFilters(query);
    const q = readFilters(query).q.toLowerCase();
    return rows.filter(row => (!university || row.universities.some(item => String(item.id) === university))
        && (!category || row.category === category)
        && (!q || `${row.subject_title} ${row.link_label}`.toLowerCase().includes(q)));
}

function addedAt(row) {
    const time = row.created_at ? new Date(row.created_at).getTime() : NaN;
    return Number.isFinite(time) ? time : null;
}

/** Added in the last NEW_DAYS days. */
export function isNewRow(row, now = Date.now()) {
    const time = addedAt(row);
    return time !== null && time <= now + DAY && now - time < NEW_DAYS * DAY;
}

export function agoText(time, now = Date.now()) {
    const days = Math.floor((now - time) / DAY);
    if (days < 1) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 31) return days + ' days ago';
    const months = Math.floor(days / 30);
    if (months < 12) return months + (months === 1 ? ' month ago' : ' months ago');
    const years = Math.floor(months / 12);
    return years + (years === 1 ? ' year ago' : ' years ago');
}

const byTitle = (a, b) => String(a.subject_title).toLowerCase().localeCompare(String(b.subject_title).toLowerCase())
    || String(a.link_label).toLowerCase().localeCompare(String(b.link_label).toLowerCase());

export function sortShared(rows, sort = 'az') {
    const list = [...rows];
    if (sort === 'newest') return list.sort((a, b) => (addedAt(b) ?? -Infinity) - (addedAt(a) ?? -Infinity) || byTitle(a, b));
    return list.sort(byTitle);
}

/** [{ slug, label, rows }] with the categories in A to Z order. */
export function groupShared(rows) {
    const groups = new Map();
    for (const row of rows) {
        if (!groups.has(row.category)) groups.set(row.category, { slug: row.category, label: row.category_label || row.category, rows: [] });
        groups.get(row.category).rows.push(row);
    }
    return [...groups.values()].sort((a, b) => a.label.toLowerCase().localeCompare(b.label.toLowerCase()));
}

/** The address of the page with some filters changed; values that are the default are left out. */
export function pageUrl(filters, change = {}) {
    const next = { ...filters, ...change };
    const params = new URLSearchParams();
    if (next.university) params.set('university', next.university);
    if (next.category) params.set('category', next.category);
    if (next.q) params.set('q', next.q);
    if (next.sort && next.sort !== 'az') params.set('sort', next.sort);
    const query = params.toString();
    return '/account/public' + (query ? '?' + query : '');
}

const plural = (count, one, many) => count + ' ' + (count === 1 ? one : many);

// A menu of choices; `allLabel` adds the first "everything" choice (null: the choices are all there is, as with the sort).
function menu(name, label, allLabel, pairs, selected) {
    const options = [...new Map(pairs)].map(([value, shown]) => `<option value="${escapeHtml(String(value))}"${selected === String(value) ? ' selected' : ''}>${escapeHtml(shown)}</option>`).join('');
    return `<label>${label} <select name="${name}">${allLabel === null ? '' : `<option value="">${allLabel}</option>`}${options}</select></label>`;
}

function renderCard(row, { now, pinned }) {
    const safe = String(row.link_url).startsWith('https://');
    const time = addedAt(row);
    const universities = row.universities.map(item => item.name);
    const where = !universities.length ? 'Everyone'
        : universities.length <= 3 ? universities.join(', ')
            : universities.slice(0, 3).join(', ') + ' +' + (universities.length - 3) + ' more';
    const meta = [row.category_label, `<span title="${escapeHtml(universities.join(', ') || 'Everyone')}">${escapeHtml(where)}</span>`];
    const metaText = escapeHtml(row.category_label) + ' · ' + meta[1] + (time !== null ? ' · Added ' + escapeHtml(agoText(time, now)) : '');
    const isPinned = row.id !== undefined && pinned.has(String(row.id));
    const title = escapeHtml(row.subject_title);
    const actions = !safe ? '' : `<div class="public-actions">
            <a class="public-open" href="${escapeHtml(row.link_url)}" target="_blank" rel="noopener noreferrer" data-open>${escapeHtml(row.link_label)}</a>${row.id === undefined ? '' : `
            <button type="button" class="public-pin${isPinned ? ' is-pinned' : ''}" data-pin aria-pressed="${isPinned}">${isPinned ? '★ Pinned' : '☆ Pin'}</button>
            <button type="button" class="public-copy" data-copy>Copy link</button>
            <button type="button" class="public-report" data-report title="Link not working? Tell the admin" aria-label="Report that the link for ${title} does not work">⚠ Report</button>`}
        </div>`;
    return `<li class="public-card"${row.id === undefined ? '' : ` data-resource-id="${escapeHtml(String(row.id))}"`}>
        <div class="public-card-head"><strong>${title}</strong>${isNewRow(row, now) ? '<span class="public-new">New</span>' : ''}</div>
        <small class="public-meta">${metaText}</small>
        ${actions}</li>`;
}

export function renderShared(rows, query = {}, { now = Date.now(), pinned = [] } = {}) {
    const filters = readFilters(query);
    const pinnedIds = new Set([...pinned].map(String));
    const shown = sortShared(filterShared(rows, filters), filters.sort);
    const filtered = Boolean(filters.university || filters.category || filters.q);
    const cardOptions = { now, pinned: pinnedIds };

    const form = `<form class="public-filters" method="get" action="/account/public" role="search" data-auto-submit>
        ${menu('university', 'University / Campus', 'All universities', rows.flatMap(row => row.universities.map(item => [String(item.id), item.name])), filters.university)}
        ${menu('category', 'Category', 'All categories', rows.map(row => [row.category, row.category_label]), filters.category)}
        ${menu('sort', 'Sort', null, Object.entries(SORTS), filters.sort)}
        <label>Subject or keyword <input type="search" name="q" maxlength="80" value="${escapeHtml(filters.q)}" list="recentSearches" autocomplete="off" placeholder="Search resources"></label>
        <button type="submit">${publicIcon('search')} Apply</button>
        <datalist id="recentSearches"></datalist></form>`;

    // category shortcuts with the number of links each would show (the other filters stay as they are)
    const forChips = filterShared(rows, { ...filters, category: '' });
    const categories = groupShared(forChips);
    const allCategories = groupShared(rows);
    const chips = allCategories.length < 2 ? '' : `<nav class="public-chips" aria-label="Categories">
        <a class="public-chip${filters.category ? '' : ' is-active'}" href="${escapeHtml(pageUrl(filters, { category: '' }))}"${filters.category ? '' : ' aria-current="true"'}>All <b>${forChips.length}</b></a>${allCategories.map(group => {
        const count = (categories.find(item => item.slug === group.slug) || { rows: [] }).rows.length;
        const active = filters.category === group.slug;
        return `<a class="public-chip${active ? ' is-active' : ''}${count || active ? '' : ' is-empty'}" href="${escapeHtml(pageUrl(filters, { category: group.slug }))}"${active ? ' aria-current="true"' : ''}>${escapeHtml(group.label)} <b>${count}</b></a>`;
    }).join('')}</nav>`;

    const newCount = shown.filter(row => isNewRow(row, now)).length;
    const universityCount = new Set(shown.flatMap(row => row.universities.map(item => String(item.id)))).size;
    const clear = filtered || filters.sort !== 'az' ? ` <a class="public-clear" href="/account/public">Clear filters</a>` : '';
    const summary = !rows.length ? '' : `<p class="public-summary" role="status">${filtered
        ? `Showing ${shown.length} of ${plural(rows.length, 'resource', 'resources')}`
        : [plural(shown.length, 'resource', 'resources'), plural(groupShared(shown).length, 'category', 'categories'), plural(universityCount, 'university', 'universities')].join(' · ')
    }${newCount ? ` · <span class="public-new-count">${newCount} new</span>` : ''}${clear}</p>`;

    let body;
    if (!rows.length) body = `<div class="public-empty">${publicIcon('folder-open', 28)}<strong>No public resources yet</strong><p>Nothing is shared between universities yet. New links appear here as soon as they are added.</p></div>`;
    else if (!shown.length) body = `<div class="public-empty">${publicIcon('search', 28)}<strong>No matching resources</strong><p>No shared resources match.${clear}</p></div>`;
    else if (filters.sort === 'newest') body = `<ul class="public-list">${shown.map(row => renderCard(row, cardOptions)).join('')}</ul>`;
    else body = groupShared(shown).map(group => `<section class="public-group" aria-labelledby="group-${escapeHtml(group.slug)}">
        <h2 id="group-${escapeHtml(group.slug)}">${escapeHtml(group.label)} <small>${group.rows.length}</small></h2>
        <ul class="public-list">${group.rows.map(row => renderCard(row, cardOptions)).join('')}</ul></section>`).join('');

    return `<section class="dash-panel public-page">${form}${chips}${summary}${body}</section>`;
}

export async function querySharedResources(pool, departmentId, degreeCourseId = null) {
    const found = await pool.query(`SELECT resource.id, resource.category, category.label AS category_label,
                resource.subject_title, resource.link_label, resource.link_url, resource.created_at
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

export async function handlePublic(req, res, store, { getSessionUsername, isStudentProfileComplete, renderStudentSidebar, pageTitle, nav, footer }) {
    if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
    const username = await getSessionUsername(req, store);
    if (!username) return res.redirect(302, '/account/login');
    const profile = await store.getStudentProfile(username);
    if (!isStudentProfileComplete(profile)) return res.redirect(302, '/account/complete-profile');
    res.setHeader('Cache-Control', 'private, no-store');
    const rows = await store.getSharedResources(profile.department_id, profile.degree_course_id);
    // the pin buttons show what is already on the Pin Board; a Pin Board that cannot be read must not hide the page
    let pinned = [];
    try { pinned = (await store.getStudentPins(username, profile.department_id, profile.degree_course_id)).map(pin => pin.resource_id); } catch (error) { pinned = []; }
    const shell = String(req.app.locals.appVersion || 'dev') + '-' + String(profile.username || username);
    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex">
    <title>${pageTitle('Public resources')}</title>
    <link href="/css/global.css" rel="stylesheet"><link href="/css/account.css" rel="stylesheet"><link href="/css/account-bell.css" rel="stylesheet"><link href="/css/portal-menu.css" rel="stylesheet"><link href="/css/category-icons.css" rel="stylesheet"><link href="/css/dashboard-calm.css" rel="stylesheet"><link href="/css/student-responsive.css" rel="stylesheet"><link href="/css/student-kit.css" rel="stylesheet"><link href="/css/public-resources.css" rel="stylesheet"><link href="/css/portal-mobile.css" rel="stylesheet">
</head>
<body>
    ${nav}
    <div class="main-layout">
        ${renderStudentSidebar({ active: 'public', semester: profile.current_semester || 1, shell })}
        <main class="content portal-content">
            <div class="account-bell" id="accountBell"></div>
            <section class="account-hero"><p class="account-eyebrow">STUDENT PORTAL / PUBLIC RESOURCES</p><h1>Public resources</h1><p>Shared with everyone, or between universities.</p></section>
            ${renderShared(rows, req.query, { pinned })}
        </main>
    </div>
    ${footer}
    <script src="/js/category-icons.js" defer></script><script src="/js/portal-menu.js" defer></script><script src="/js/portal-sidebar-jumps.js" defer></script><script src="/js/portal-drawer.js" defer></script>
    <script src="/js/student-kit.js" defer></script>
    <script src="/js/public-page.js" defer></script><script src="/js/overview-hero.js" defer></script>
    <script src="/js/tv-keypad.js" defer></script>
</body>
</html>`);
}
