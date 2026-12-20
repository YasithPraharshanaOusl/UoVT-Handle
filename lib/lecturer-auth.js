export const LECTURER_COOKIE = 'lecturerSessionToken';
export const LECTURER_SESSION_TTL = 8 * 60 * 60;

export async function getLecturerUser(req, { store, security } = {}) {
    const token = security.parseCookies(req)[LECTURER_COOKIE];
    if (!token) return null;
    const username = await store.getSession(token, 'lecturer');
    if (!username) return null;
    const lecturer = await store.findLecturer(username);
    if (!lecturer || lecturer.status !== 'active' || lecturer.deactivated_at) return null;
    const assignments = await store.getLecturerAssignments(lecturer.id);
    return {
        id: lecturer.id,
        username: lecturer.username,
        name: lecturer.display_name,
        email: lecturer.email || '',
        mustChange: Boolean(lecturer.must_change_password),
        assignments
    };
}
