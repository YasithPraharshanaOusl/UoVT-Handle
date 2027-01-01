// Resource Studio > Access: where one shared resource appears for each department or degree.
import { escapeHtml as e } from './html.js';
import { adminHead, adminTopbar } from './admin-layout.js';
import { adminMay, adminUsername } from './admin-auth.js';
import { periodLabel, periodOptions } from './library-period.js';
import { batchLabel } from './resource-batch.js';
import { addToMany } from './resource-bulk-placements.js';
import { parseId } from './api-validate.js';
import { appendGrants, grantEditor, grantOptions } from './resource-grants.js';
import { placementEditor, teachingOptions } from './resource-placement-editor.js';
import { savePlacements, revisionOf } from './resource-placements.js';

const PATH = '/team/resource-studio/access';
const list = value => [].concat(value ?? []);

/** Form arrays -> placements. A row with no department chosen is left out (that is how a row is removed). */
export function rowsFromBody(body = {}) {
    const [target, year, semester, subject, code] = ['target', 'year', 'semester', 'subject', 'code'].map(name => list(body[name]));
    const assignment = list(body.assignment), curriculum = list(body.curriculum);
    return target.map((value, i) => {
        if (value === '') return null;
        if (typeof value !== 'string' || !/^\d+:\d*$/.test(value)) return { departmentId: null };
        const [departmentId, degreeCourseId] = value.split(':');
        return departmentId ? { departmentId, degreeCourseId: degreeCourseId || null, studyYear: year[i], semester: semester[i], subjectTitle: subject[i], moduleCode: code[i], assignmentId: assignment[i], curriculum: curriculum[i] } : null;
    }).filter(Boolean);
}

async function record(store, subject, detail) {
    try {
        await store.recordSecurityEvent?.({ eventType: 'resource_places_changed', severity: 'info', subject, detail, actor: await adminUsername(store) || 'admin' });
    } catch (error) { console.error('Audit entry could not be written:', error.message); }
}

export async function searchResources(pool, { id = 0, q = '', page = 1 }) {
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    const { rows } = await pool.query(`SELECT id, subject_title, link_label FROM portal_resources
        WHERE id = $1 OR (active AND (subject_title ILIKE $2 OR link_label ILIKE $2 OR link_url ILIKE $2))
        ORDER BY (id = $1) DESC, id DESC LIMIT 51 OFFSET $3`, [id, like, (page - 1) * 50]);
    return { resources: rows.slice(0, 50), more: rows.length > 50 };
}

const previewRows = (heading, items, resourceRows = false) => `<details class="rs-bulk-review-group"${items.length ? ' open' : ''}>
    <summary>${heading} <span>${items.length}</span></summary>
    ${items.length ? `<ul>${items.map(item => resourceRows
        ? `<li><strong>${e(item.subject_title || 'Untitled resource')}</strong> <span>Resource #${e(String(item.id))}</span><code>${e(String(item.link_url || ''))}</code></li>`
        : `<li><code>${e(String(item))}</code></li>`).join('')}</ul>` : '<p>None.</p>'}
    </details>`;

export function bulkPlacementReview(body, result, targetLabel = '') {
    const { toAdd = [], alreadyMapped = [], ambiguous = [], missingLinks = [] } = result;
    const confirm = toAdd.length ? `<form method="POST" action="${PATH}" class="rs-bulk-review-confirm">${['links', 'target', 'year', 'semester', 'subject', 'code'].map(name =>
        `<input type="hidden" name="${name}" value="${e(String(body[name] ?? ''))}">`).join('')}<input type="hidden" name="confirm" value="1">
        <button class="admin-primary-button">Confirm and add ${Number(result.add)}</button></form>` : '';
    return `<section class="rs-card rs-bulk-review" aria-labelledby="rs-bulk-review-title">
        <h2 id="rs-bulk-review-title">Review exact placement changes</h2>
        <p>Nothing has been saved. Target: <strong>${e(targetLabel || String(body.target || 'Selected destination'))}</strong>, year ${e(String(body.year || ''))}, semester ${e(String(body.semester || ''))}.</p>
        <p>${toAdd.length} will be added · ${alreadyMapped.length} already mapped · ${ambiguous.length} ambiguous · ${missingLinks.length} not found.</p>
        ${previewRows('Will be added', toAdd, true)}
        ${previewRows('Already mapped; unchanged', alreadyMapped, true)}
        ${previewRows('Ambiguous; map individually', ambiguous)}
        ${previewRows('Not found; check the exact URL', missingLinks)}
        ${confirm || '<p role="status">There are no new placements to confirm. Existing resources and placements remain unchanged.</p>'}
    </section>`;
}

export async function placementOptions(pool) {
    const { rows } = await pool.query(`SELECT d.id AS department, c.id AS course, u.id AS university_id, f.id AS faculty_id, f.name AS faculty,
        (d.active AND f.active AND u.active) AS department_active, c.semesters_per_year, c.duration_years, c.name AS degree, d.name AS department_name, u.name AS university, (d.active AND f.active AND u.active AND COALESCE(c.active, TRUE)) AS active, concat_ws(' · ', u.name, f.name, d.name) AS place
        FROM portal_departments d JOIN portal_faculties f ON f.id = d.faculty_id JOIN portal_universities u ON u.id = f.university_id
        LEFT JOIN portal_degree_courses c ON c.department_id = d.id ORDER BY place, degree`);
    const found = new Map();
    for (const row of rows) {
        const tail = `${row.department_name}, ${row.university}`;
        found.set(`${row.department}:`, [`All degrees · ${tail}`, row.place, { ...row, active: row.department_active }]);
        if (row.course) found.set(`${row.department}:${row.course}`, [`${row.degree} · ${tail}${row.active ? '' : ' (inactive)'}`, row.place, row]);
    }
    return [...found].map(([value, fields]) => [value, ...fields]);
}

/** Options grouped by university, faculty and department. */
export function choices(targets, chosen = '') {
    const groups = new Map();
    for (const [value, label, place, row] of targets) {
        const meta = row ? ` data-university="${e(row.university)}" data-university-id="${Number(row.university_id)}" data-faculty="${e(row.faculty)}" data-faculty-id="${Number(row.faculty_id)}" data-department="${e(row.department_name)}" data-department-id="${Number(row.department)}" data-degree="${e(row.degree)}" data-per-year="${Number(row.semesters_per_year) || 2}" data-years="${Number(row.duration_years) || 4}"${row.active ? '' : ' disabled'}` : '';
        groups.set(place, `${groups.get(place) || ''}<option value="${e(value)}"${value === chosen ? ' selected' : ''}${meta}>${e(label)}</option>`);
    }
    return [...groups].map(([place, items]) => `<optgroup label="${e(place)}">${items}</optgroup>`).join('');
}

const filterBox = '<label>Find a department or degree <input type="search" data-filter autocomplete="off"></label>';

const secure = url => /^https:\/\//i.test(url || '') ? url : '';
const TYPES = [['yt', 'YouTube'], ['drive', 'Google Drive'], ['telegram', 'Telegram'], ['whatsapp', 'WhatsApp'], ['default', 'Web link']];

/** The resource as students see it, with an edit form that posts to the Library's own save action. */
export function detailsCard(resource, categories) {
    const cover = secure(resource.subject_image_url || resource.automatic_image_url);
    const link = secure(resource.link_url);
    const category = categories.find(item => item.slug === resource.category)?.label || resource.category;
    const period = periodLabel(resource.semester) || (resource.study_year ? `Year ${Number(resource.study_year)}` : 'Whole programme');
    const field = (label, name, value, extra) => `<label>${label} <input name="${name}" value="${e(value || '')}" ${extra}></label>`;
    return `<section class="rs-card"><h2>${e(resource.subject_title)}</h2>
        ${cover ? `<img src="${e(cover)}" alt="" width="160" referrerpolicy="no-referrer">` : '<p>No cover yet. <a href="/team/resource-studio/covers">Manage covers</a></p>'}
        <p>${link ? `<a href="${e(link)}" target="_blank" rel="noopener noreferrer">${e(resource.link_label)}</a>` : e(resource.link_label)}</p>
        <p>${e([category, period, resource.batch ? batchLabel(resource.batch) : '', resource.admin_only ? 'Admin only' : !resource.active ? 'Hidden' : resource.visible_to_all_departments ? 'Visible to all registered students' : 'Visible to selected academic groups'].filter(Boolean).join(', '))}</p>
        <details><summary>Edit details</summary><form method="POST" action="/team/resource-studio/library" data-guard>
        <input type="hidden" name="action" value="update-resource-details"><input type="hidden" name="resourceId" value="${Number(resource.id)}">
        ${field('Subject', 'subjectTitle', resource.subject_title, 'maxlength="120" required')}${field('Link name', 'linkLabel', resource.link_label, 'maxlength="100" required')}${field('Address', 'linkUrl', resource.link_url, 'type="url" required')}
        <label>Type, if the address is not recognised <select name="linkType">${TYPES.map(([value, label]) => `<option value="${value}"${value === resource.link_type ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
        <label>Category <select name="category" required>${categories.map(item => `<option value="${e(item.slug)}"${item.slug === resource.category ? ' selected' : ''}>${e(item.label)}</option>`).join('')}</select></label>
        <label>Period <select name="semester" required><option value="">Choose</option>${periodOptions(resource.semester ?? '', { escape: e })}</select></label>
        ${field('Batch', 'batch', resource.batch, 'maxlength="20"')}
        ${periodLabel(resource.semester) ? '' : '<p>Choosing a period moves this year or programme link into that period.</p>'}
        <p>Saving opens the Library, which shows the result.</p><button class="admin-primary-button">Save details</button></form></details></section>`;
}

/** After an import: carry the links to bulk mapping, where a preview comes before any write. */
export function mapImportedCard(urls) {
    const links = [...new Set(urls)];
    if (!links.length || process.env.RESOURCE_PLACEMENTS !== 'on') return '';
    return `<form method="POST" action="${PATH}#bulk" class="rs-card"><input type="hidden" name="links" value="${e(links.slice(0, 500).join('\n'))}">
        <button class="admin-secondary-button">Add ${Math.min(links.length, 500)} imported links to a custom place</button>${links.length > 500 ? '<p>Only the first 500 links are carried over.</p>' : ''}</form>`;
}

/** What is saved now, in the words a student would recognise. */
function summaryOf(saved, targets) {
    if (!saved.length) return '';
    const names = new Map(targets.map(([value, label]) => [value, label]));
    const off = process.env.RESOURCE_PLACEMENTS === 'on' ? '' : '<p>Mapping is switched off, so students do not see these places yet.</p>';
    return `<section class="rs-card"><h2>Saved extra places</h2>${off}<ul>${saved.map(row =>
        `<li>${e(row.subject_title)}: year ${Number(row.study_year)}, semester ${Number(row.semester)}, ${e(names.get(`${row.department_id}:${row.degree_course_id || ''}`) || 'Unknown department')}</li>`).join('')}</ul></section>`;
}

/** Returns { redirect } after a save, otherwise { html }. Writes are System Admin only and need the feature flag. */
export async function accessPage(req) {
    const store = req.app.locals.portalStore;
    await store.initialize();
    const pool = store.getPool();
    const enabled = process.env.RESOURCE_PLACEMENTS === 'on';
    const id = parseId(req.method === 'POST' ? req.body?.resource : req.query?.resource) || 0;
    let note = enabled ? (req.query?.saved ? 'Saved.' : '') : 'Custom semester mapping is switched off. You can still add academic access and edit details.';
    if (req.query?.shared) note = (enabled ? '' : note + ' ') + 'Academic access saved.';
    let form = '';
    const q = String(req.query?.q || '').trim().slice(0, 100);
    const page = Math.max(1, Math.trunc(Number(req.query?.page)) || 1);
    const sharing = req.body?.action === 'append-grants';
    let canWrite = false;
    const targets = enabled ? await placementOptions(pool) : [];
    if (req.method === 'POST') {
        canWrite = (enabled || sharing) && await adminMay(req, store, 'admin.settings.manage');
        if (!canWrite) note = 'Academic mapping is switched off or not allowed. Nothing was saved.';
    }
    try {
        if (canWrite && sharing && id) {
            const result = await appendGrants(pool, id, req.body.grant);
            if (!result.error) {
                store.clearMemo();
                await record(store, String(id), `${result.added} academic access selections added`);
                return { redirect: `${PATH}?resource=${id}&shared=1` };
            }
            note = result.error;
        }
        if (canWrite && !sharing && id && req.body.action === 'save-placements') {
            const result = await savePlacements(pool, id, rowsFromBody(req.body), null, String(req.body.revision ?? ''));
            if (!result.error) { store.clearMemo(); await record(store, String(id), `${result.saved} places saved`); return { redirect: `${PATH}?resource=${id}&saved=1` }; }
            note = `${result.error} Nothing was saved.`;
        }
        if (canWrite && !sharing && !id && req.body?.links !== undefined && req.body.target) {
            const preview = req.body.confirm !== '1';
            const done = await addToMany(pool, req.body, { preview });
            if (done.error) note = done.error;
            else {
                const rest = `${done.skipped} already mapped, ${done.missing} not found, ${done.ambiguous.length} ambiguous.`;
                if (preview) {
                    note = `Preview, nothing saved yet: ${done.add} to add, ${rest}`;
                    const targetLabel = targets.find(([value]) => value === req.body.target)?.[1] || '';
                    form = bulkPlacementReview(req.body, done, targetLabel);
                } else {
                    note = `${done.added} added, ${rest}`;
                    store.clearMemo();
                    await record(store, 'bulk', `${done.added} places added`);
                }
            }
        }
        const { resources, more } = await searchResources(pool, { id, q, page });
        const turn = (to, label) => `<a href="${PATH}?q=${encodeURIComponent(q)}&amp;page=${to}&amp;resource=${id || ''}">${label}</a>`;
        form += `<div class="rs-search-pair"><form method="GET" action="${PATH}" class="rs-card"><label>Search resources <input type="search" name="q" maxlength="100" value="${e(q)}"></label><input type="hidden" name="resource" value="${id || ''}"><button class="admin-secondary-button">Search</button></form>
            ${resources.length ? `<form method="GET" action="${PATH}" class="rs-card"><input type="hidden" name="q" value="${e(q)}"><input type="hidden" name="page" value="${page}"><label>Resource <select name="resource">${resources.map(r => `<option value="${r.id}"${Number(r.id) === id ? ' selected' : ''}>${e(`${r.subject_title} · ${r.link_label} (#${r.id})`)}</option>`).join('')}</select></label><button class="admin-secondary-button">Open</button>${page > 1 ? turn(page - 1, 'Previous results') : ''}${more ? turn(page + 1, 'More results') : ''}</form>` : '<p role="status">No resources found.</p>'}</div>`;
        if (id) {
            const resource = (await pool.query('SELECT id, subject_title, description, link_label, link_url, link_type, category, semester, study_year, batch, admin_only, visible_to_all_departments, active, subject_image_url, automatic_image_url FROM portal_resources WHERE id = $1', [id])).rows[0];
            if (resource) form += detailsCard(resource, await store.getResourceCategories({ includeInactive: true }));
            if (resource && !resource.admin_only && !resource.visible_to_all_departments)
                form += grantEditor(resource, await grantOptions(pool, id));
            if (resource && enabled) {
                const saved = (await pool.query('SELECT * FROM portal_resource_placements WHERE resource_id = $1 ORDER BY id', [id])).rows;
                form += summaryOf(saved, targets);
                form += placementEditor(resource, targets, saved, revisionOf(saved), await teachingOptions(pool));
            }
        }
        if (enabled) form += `<form method="POST" action="${PATH}" id="bulk" data-guard class="rs-card"><h2>One place for many links</h2>
            <label>Links, one per line <textarea name="links" rows="5" required>${e(req.body?.target ? '' : String(req.body?.links || ''))}</textarea></label>
            ${filterBox}<label>Department or degree <select name="target" required><option value="">Choose</option>${choices(targets)}</select></label>
            <label>Year <input type="number" name="year" min="1" max="8" required></label><label>Semester <input type="number" name="semester" min="1" max="24" required></label>
            <label>Subject (empty = keep each one) <input name="subject" maxlength="200"></label><label>Module code <input name="code" maxlength="40"></label>
            <button class="admin-primary-button">Preview placements</button></form>`;
    } catch (error) {
        if (!enabled || error.code !== '42P01' || !error.message.includes('portal_resource_placements')) throw error;
        note = 'Run supabase/migrations/resource_placements.sql first. Nothing was saved.';
    }
    return { html: `<!doctype html><html lang="en"><head>${adminHead('Access mapping')}<link rel="stylesheet" href="/css/resource-studio.css"><script src="/js/resource-access.js" type="module"></script></head><body>${adminTopbar('dashboard')}
        <main id="admin-main" tabindex="-1" class="admin-container rs-overview"><header class="rs-hero"><div><h1>Academic access</h1><p>Choose a resource to share across universities or manage study periods. Existing access stays in place.</p></div><a class="admin-secondary-button" href="/team/resource-studio/library">Library</a></header>
        ${note ? `<p class="admin-alert" role="status">${e(note)}</p>` : ''}${form}</main></body></html>` };
}
