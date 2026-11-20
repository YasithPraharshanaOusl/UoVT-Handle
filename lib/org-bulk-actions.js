// Hide, show or delete many universities, faculties, departments, degrees, document categories or announcements at once (the bulk bar of the
// Organisation pages and Document categories). Every item goes through the same store function and the same rules as a single
// change, so an item that is in use (students, links, faculties or departments below it) or built in is skipped and counted,
// never force-deleted. The page tells the admin how many were changed and how many were kept.
export const ORG_BULK_ACTION = 'bulk-org';
export const MAX_ORG_BULK = 1000;

const positiveInt = value => /^\d{1,12}$/.test(value) && Number(value) > 0 ? value : null;
const slug = value => /^[A-Za-z0-9_-]{1,80}$/.test(value) ? value : null;

export const ORG_KINDS = {
    university: { one: 'university', many: 'universities', parse: positiveInt, set: (s, id, on) => s.setUniversityActive(Number(id), on), remove: (s, id) => s.deleteUniversity(Number(id)),
        why: 'it is the home university, or has faculties or students' },
    faculty: { one: 'faculty', many: 'faculties', parse: positiveInt, set: (s, id, on) => s.setFacultyActive(Number(id), on), remove: (s, id) => s.deleteFaculty(Number(id)),
        why: 'it still has departments' },
    department: { one: 'department', many: 'departments', parse: positiveInt, set: (s, id, on) => s.setDepartmentActive(Number(id), on), remove: (s, id) => s.deleteDepartment(Number(id)),
        why: 'it has students, links or degrees' },
    degree: { one: 'degree', many: 'degrees', parse: positiveInt, set: (s, id, on) => s.setDegreeCourseActive(Number(id), on), remove: (s, id) => s.deleteDegreeCourse(Number(id)),
        why: 'students, representatives or shared links use it' },
    announcement: { one: 'announcement', many: 'announcements', parse: positiveInt, set: (s, id, on) => s.setAnnouncementActive(Number(id), on), remove: (s, id) => s.deleteAnnouncement(Number(id)),
        why: 'it no longer exists' },
    category: { one: 'category', many: 'categories', parse: slug, set: (s, id, on) => s.setResourceCategoryActive(id, on), remove: (s, id) => s.deleteResourceCategory(id),
        why: 'it is built in, or links use it' }
};

/** The `ids` field: one comma separated text (or a list), cleaned, de-duplicated and capped. */
export function readOrgIds(value, kind) {
    const rule = ORG_KINDS[kind];
    if (!rule) return [];
    const parts = (Array.isArray(value) ? value : [value]).flatMap(item => typeof item === 'string' ? item.split(',') : []);
    const seen = new Set();
    for (const part of parts) {
        const id = rule.parse(part.trim());
        if (id) seen.add(id);
        if (seen.size >= MAX_ORG_BULK) break;
    }
    return [...seen];
}

/** Run one change on every chosen item. Returns { message, messageType }. */
export async function runOrgBulkAction(store, body, actor) {
    const kind = Object.hasOwn(ORG_KINDS, body?.kind) ? body.kind : null;
    const op = ['show', 'hide', 'delete'].includes(body?.op) ? body.op : null;
    const ids = readOrgIds(body?.ids, kind);
    if (!kind || !op || !ids.length) return { message: 'Tick at least one item and choose what to do.', messageType: 'error' };
    if (op === 'delete' && body?.confirmDelete !== 'yes') return { message: 'Tick the box to confirm the permanent deletion.', messageType: 'error' };
    const rule = ORG_KINDS[kind];
    const count = n => `${n.toLocaleString()} ${n === 1 ? rule.one : rule.many}`;
    let changed = 0;
    try {
        for (const id of ids) {
            const done = op === 'delete' ? await rule.remove(store, id) : await rule.set(store, id, op === 'show');
            if (done) changed += 1;
        }
    } catch (error) {
        console.error('Bulk organisation change failed:', error);
        return { message: 'The change could not be finished. Some items may have been changed; check the list and try again.', messageType: 'error' };
    }
    await Promise.resolve(store.recordSecurityEvent?.({ eventType: 'organization_bulk_change', severity: op === 'delete' ? 'warning' : 'info', actor, detail: `Admin ran "${op}" on ${ids.length} ${rule.many}.` })).catch(() => {});
    const skipped = ids.length - changed;
    const done = op === 'delete' ? `${count(changed)} deleted.` : op === 'show' ? `${count(changed)} shown to students.` : `${count(changed)} hidden from students (nothing was deleted).`;
    const kept = !skipped ? ''
        : op === 'delete' ? ` ${count(skipped)} kept because ${rule.why}. Hide ${skipped === 1 ? 'it' : 'them'} instead, or clear what uses ${skipped === 1 ? 'it' : 'them'} first.`
            : ` ${count(skipped)} unchanged (already in that state, or cannot be changed).`;
    return { message: done + kept, messageType: changed ? 'success' : 'error' };
}
