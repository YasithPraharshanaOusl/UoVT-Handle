// What a department representative fills in when adding a learning resource. It is the same set of details the admin's
// "Add learning resource" form asks for (category, period, subject, link type, button label, link, audience), so the admin
// receives complete details and can publish a submission exactly as it was sent.
// The audience is a REQUEST that stays inside the representative's own scope; the admin can still narrow it when approving.

export const LINK_TYPES = ['yt', 'telegram', 'drive', 'whatsapp', 'default'];

export const LINK_TYPE_LABELS = {
    yt: 'YouTube playlist / video',
    telegram: 'Telegram group / channel',
    drive: 'Google Drive notes',
    whatsapp: 'WhatsApp group',
    default: 'Other website'
};

// own = the representative's degree course (or department), courses = several degree courses of the same department, public = every student.
export const AUDIENCES = ['own', 'courses', 'public'];

/**
 * The degree courses a representative may pick besides their own: the ACTIVE courses of their department, offered only when the
 * department has two or more (the same rule as the admin's picker). Returns [{ id, name, code }].
 */
export function departmentCourseChoices(courseRows, departmentId) {
    const rows = (Array.isArray(courseRows) ? courseRows : [])
        .filter(row => row && row.active !== false && String(row.department_id) === String(departmentId));
    return rows.length >= 2 ? rows.map(row => ({ id: Number(row.id), name: String(row.name), code: row.code || null })) : [];
}

/** What a link type is when the representative did not choose one (old submissions): YouTube or Drive, from the address. */
export function guessLinkType(url) {
    return /youtu\.?be|youtube\.com/i.test(String(url || '')) ? 'yt' : 'drive';
}
