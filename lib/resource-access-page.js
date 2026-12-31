// Resource Studio > Access: where one shared resource appears for each department or degree.
import { escapeHtml as e } from './html.js';
import { adminHead, adminTopbar } from './admin-layout.js';
import { addToMany } from './resource-bulk-placements.js';
import { savePlacements } from './resource-placements.js';

const PATH = '/team/resource-studio/access';
const list = value => [].concat(value ?? []);

/** Form arrays -> placements. A row with no department chosen is left out (that is how a row is removed). */
export function rowsFromBody(body = {}) {
    const [target, year, semester, subject, code] = ['target', 'year', 'semester', 'subject', 'code'].map(name => list(body[name]));
    return target.map((value, i) => {
        const [departmentId, degreeCourseId] = String(value).split(':');
        return departmentId ? { departmentId, degreeCourseId: degreeCourseId || null, studyYear: year[i], semester: semester[i], subjectTitle: subject[i], moduleCode: code[i] } : null;
    }).filter(Boolean);
}

async function options(pool) {
    const { rows } = await pool.query(`SELECT d.id AS department, c.id AS course, c.name AS degree, concat_ws(' · ', u.name, f.name, d.name) AS place
        FROM portal_departments d JOIN portal_faculties f ON f.id = d.faculty_id JOIN portal_universities u ON u.id = f.university_id
        LEFT JOIN portal_degree_courses c ON c.department_id = d.id ORDER BY place, degree`);
    const found = new Map();
    for (const row of rows) {
        found.set(`${row.department}:`, `${row.place} (all degrees)`);
        if (row.course) found.set(`${row.department}:${row.course}`, `${row.place} · ${row.degree}`);
    }
    return [...found];
}

const line = (targets, row = {}) => {
    const chosen = row.department_id ? `${row.department_id}:${row.degree_course_id || ''}` : '';
    return `<fieldset class="rs-card"><label>Department or degree <select name="target"><option value="">Not used</option>${targets.map(([value, label]) => `<option value="${value}"${value === chosen ? ' selected' : ''}>${e(label)}</option>`).join('')}</select></label>
        <label>Year <input type="number" name="year" min="1" max="10" value="${e(String(row.study_year || ''))}"></label>
        <label>Semester (1–8, whole degree) <input type="number" name="semester" min="1" max="12" value="${e(String(row.semester || ''))}"></label>
        <label>Subject <input name="subject" maxlength="200" value="${e(row.subject_title || '')}"></label>
        <label>Module code <input name="code" maxlength="40" value="${e(row.module_code || '')}"></label></fieldset>`;
};

/** Returns { redirect } after a save, otherwise { html }. The caller has already checked for a System Admin. */
export async function accessPage(req) {
    const store = req.app.locals.portalStore;
    await store.initialize();
    const pool = store.getPool();
    const id = Number(req.method === 'POST' ? req.body?.resource : req.query?.resource) || 0;
    let note = req.query?.saved ? 'Saved.' : '';
    let form = '';
    try {
        if (req.method === 'POST' && id) {
            const result = await savePlacements(pool, id, rowsFromBody(req.body), null);
            if (!result.error) { store.clearMemo(); return { redirect: `${PATH}?resource=${id}&saved=1` }; }
            note = `${result.error} Nothing was saved.`;
        }
        if (req.method === 'POST' && req.body?.links !== undefined) {
            const done = await addToMany(pool, req.body);
            if (!done.error) store.clearMemo();
            note = done.error || `${done.added} places added. ${done.missing} links were not found.`;
        }
        const targets = await options(pool);
        const resources = (await pool.query('SELECT id, subject_title, link_label FROM portal_resources WHERE active OR id = $1 ORDER BY (id = $1) DESC, id DESC LIMIT 500', [id])).rows;
        form = `<form method="GET" action="${PATH}" class="rs-card"><label>Resource <select name="resource">${resources.map(r => `<option value="${r.id}"${Number(r.id) === id ? ' selected' : ''}>${e(`${r.subject_title} · ${r.link_label} (#${r.id})`)}</option>`).join('')}</select></label><button class="admin-secondary-button">Open</button></form>`;
        if (id) {
            const saved = (await pool.query('SELECT * FROM portal_resource_placements WHERE resource_id = $1 ORDER BY id', [id])).rows;
            form += `<form method="POST" action="${PATH}"><input type="hidden" name="resource" value="${id}">${[...saved, {}, {}, {}].map(row => line(targets, row)).join('')}<button class="admin-primary-button">Save placements</button></form>`;
        }
        form += `<form method="POST" action="${PATH}" class="rs-card"><h2>One place for many links</h2>
            <label>Links, one per line <textarea name="links" rows="5" required></textarea></label>
            <label>Department or degree <select name="target" required><option value="">Choose</option>${targets.map(([value, label]) => `<option value="${value}">${e(label)}</option>`).join('')}</select></label>
            <label>Year <input type="number" name="year" min="1" max="10" required></label><label>Semester <input type="number" name="semester" min="1" max="12" required></label>
            <label>Subject (empty = keep each one) <input name="subject" maxlength="200"></label><label>Module code <input name="code" maxlength="40"></label>
            <button class="admin-primary-button">Add to all</button></form>`;
    } catch (error) {
        if (error.code !== '42P01') throw error;
        note = 'Run supabase/migrations/resource_placements.sql first. Nothing was saved.';
    }
    return { html: `<!doctype html><html lang="en"><head>${adminHead('Access mapping')}<link rel="stylesheet" href="/css/resource-studio.css"></head><body>${adminTopbar('dashboard')}
        <main id="admin-main" tabindex="-1" class="admin-container rs-overview"><h1>Academic access mapping</h1><p>Choose a resource, then say where else it appears. Existing access stays.</p>
        ${note ? `<p class="admin-alert" role="status">${e(note)}</p>` : ''}${form}</main></body></html>` };
}
