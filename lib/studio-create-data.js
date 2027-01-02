import { readSubjectImage } from './subject-image.js';
import { semesterCode } from './library-period.js';
import { readBatch } from './resource-batch.js';
import { yearOfSemester, semestersFor, readPeriodsPerYear } from './study-period.js';
import { termLabelOf } from './term-structure.js';
import { validatePlacements } from './resource-placements.js';
import { resolveResourcePlatform } from '../pages/js/resource-link-platform.js';

// The picker uses IDs throughout. A shared name is never sufficient to grant access.
export async function academicOptions(pool) {
    const { rows } = await pool.query(`SELECT u.id AS uid, u.name AS uname, f.id AS fid, f.name AS fname,
        d.id AS did, d.name AS dname, c.id AS cid, c.name AS cname, c.duration_years, c.semesters_per_year, c.term_label
        FROM portal_universities u
        LEFT JOIN portal_faculties f ON f.university_id=u.id AND f.active
        LEFT JOIN portal_departments d ON d.faculty_id=f.id AND d.active
        LEFT JOIN portal_degree_courses c ON c.department_id=d.id AND c.active
        WHERE u.active ORDER BY u.name,u.id,f.name,f.id,d.name,d.id,c.name,c.id`);
    const nodes = new Map();
    for (const row of rows) {
        let parent = '';
        for (const level of ['u', 'f', 'd', 'c']) {
            const id = Number(row[level + 'id']);
            if (!id) break;
            const key = level + ':' + id;
            if (!nodes.has(key)) {
                const value = { key, parent, name: row[level + 'name'] };
                if (level === 'c') {
                    value.count = semestersFor(row.duration_years, row.semesters_per_year).length;
                    value.perYear = readPeriodsPerYear(row.semesters_per_year);
                    value.term = termLabelOf(row.term_label);
                }
                nodes.set(key, value);
            }
            parent = key;
        }
    }
    return [...nodes.values()];
}

export function resourceUrl(value) {
    if (typeof value !== 'string' || !/^https:\/\/[^\s/]/i.test(value) || value.length > 2048 || /[\s<>"\\]/.test(value))
        return null;
    try {
        const u = new URL(value);
        return u.hostname && !u.username && !u.password ? value : null;
    } catch {
        return null;
    }
}

const scopeKeys = { u: 'universityIds', f: 'facultyIds', d: 'departmentIds', c: 'degreeCourseIds' };
const text = (value, max) => (typeof value === 'string' && value.length <= max ? value.trim() : null);
export function readComposition(input, catalog) {
    const { nodes, categories, placements, lecturers } = catalog;
    if (input.image != null && typeof input.image !== 'string') return { error: 'Choose a valid cover.' };
    const title = text(input.title, 160),
        label = text(input.label, 120);
    const url = resourceUrl(input.url);
    const type = resolveResourcePlatform(url, input.linkType);
    const description = text(input.description ?? '', 600);
    if (description === null) return { error: 'The description can have up to 600 characters.' };
    const batch = readBatch(input.batch);
    const image = readSubjectImage(input.image);
    if (!title || !label || !url || !type || !categories.some((c) => c.slug === input.category))
        return { error: 'Choose an active category, a title, a button label and a valid HTTPS link.' };
    if (!batch.ok || !image.ok) return { error: batch.error || image.error };
    if (typeof input.hidden !== 'boolean' || !['selected', 'all', 'admin'].includes(input.mode))
        return { error: 'Check the access and visibility settings.' };
    const selected = input.mode === 'selected';
    if (!Array.isArray(input.rows) || input.rows.length > 100 || selected !== input.rows.length > 0)
        return { error: 'Choose 1–100 academic destinations, or change the access mode.' };
    const visibility = {
        all: input.mode === 'all',
        adminOnly: input.mode === 'admin',
        departmentIds: [],
        universityIds: [],
        facultyIds: [],
        degreeCourseIds: []
    };
    const directory = new Map(nodes.map((n) => [n.key, n]));
    const chosen = new Set(input.rows.map((r) => r?.key));
    // Semester placements grant access themselves. Only broad or non-semester targets need direct grants.
    const mapped = [];
    let base = null;
    for (const row of selected ? input.rows : [{ period: input.period }]) {
        const node = selected && directory.get(row?.key);
        if (selected && !node) return { error: 'A destination is unavailable. Reload the page and select it again.' };
        for (let key = node?.parent; key; key = directory.get(key)?.parent) {
            if (chosen.has(key)) return { error: 'Remove overlapping access before saving.' };
        }
        const period = row.period;
        const sem = Number.isInteger(period) ? semesterCode(period) : null;
        const stored = period === 'common' ? 0 : period === 'pre' ? 9 : sem;
        if (stored == null || (sem && period > (node?.count || 24))) return { error: 'Choose a valid study period.' };
        const [level, id] = node ? node.key.split(':') : [];
        if (placements && sem && ['c', 'd'].includes(level)) {
            if (
                row.assignmentId &&
                !lecturers?.some(
                    (a) =>
                        a.id === row.assignmentId &&
                        a.department === Number(level === 'c' ? node.parent.slice(2) : id) &&
                        (!a.course || node.key === 'c:' + a.course)
                )
            )
                return { error: 'Select an active lecturer assignment.' };
            if (
                text(row.subject ?? '', 200) === null ||
                text(row.moduleCode ?? '', 40) === null ||
                text(row.curriculum ?? '', 80) === null ||
                (!lecturers && row.curriculum)
            )
                return { error: 'Check the subject, module code and curriculum.' };
            mapped.push({
                departmentId: level === 'c' ? node.parent.slice(2) : id,
                degreeCourseId: level === 'c' ? id : null,
                studyYear: yearOfSemester(period, node.perYear),
                semester: period,
                subjectTitle: text(row.subject, 200) || title,
                moduleCode: row.moduleCode,
                assignmentId: row.assignmentId,
                curriculum: row.curriculum
            });
        } else {
            if (row.assignmentId || row.curriculum || row.moduleCode || row.subject)
                return { error: 'Teaching details require a semester placement.' };
            if (base !== null && stored !== base) return { error: 'Broad access groups must share one base period.' };
            base = stored;
            if (node) {
                if (input.rows.some((s) => s !== row && s?.key === row.key))
                    return { error: 'Use distinct semester placements or a single shared period.' };
                visibility[scopeKeys[level]].push(Number(id));
            }
        }
    }
    const result = validatePlacements(mapped, null);
    if (result.error) return { error: result.error };
    return {
        category: input.category,
        period: base ?? semesterCode(mapped[0].semester),
        visibility,
        resource: { title, description, batch: batch.value, link: { url, type, label } },
        placements: mapped,
        studio: { image: image.value, hidden: input.hidden }
    };
}
