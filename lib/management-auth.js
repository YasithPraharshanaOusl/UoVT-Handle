import { adminReady, adminUsername } from './admin-auth.js';
import { isAllowed } from './permissions.js';

export const MANAGEMENT_COOKIE = 'managerSessionToken';
export const MANAGEMENT_SESSION_TTL = 8 * 60 * 60;

const activeManager = row => Boolean(row && row.role === 'manager' && row.active && row.approval === 'approved'
    && !row.removed_at && !row.blocked_permanent
    && !(row.blocked_until && Date.parse(row.blocked_until) > Date.now()));

// Admins may enter this workspace with their existing Admin session. A manager must use a separate manager session.
export async function getManagementUser(req, { store, support, security } = {}) {
    if (await adminReady(req, store)) {
        const username = (await adminUsername(store)) || 'admin';
        return { id: null, username, name: username, role: 'admin', mustChange: false, isAdmin: true };
    }
    const token = security.parseCookies(req)[MANAGEMENT_COOKIE];
    if (!token || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) return null;
    const lookup = store.getSessionCached || store.getSession;
    const username = await lookup(token, 'manager');
    if (!username) return null;
    const row = await support.findStaff(username);
    if (!activeManager(row)) return null;
    return {
        id: row.id, username: row.username, name: row.display_name || row.username,
        role: 'manager', mustChange: Boolean(row.must_change_password), isAdmin: false
    };
}

export function managementCan(user, capability) {
    return Boolean(user && isAllowed(user.role, capability));
}

export function isActiveManagerRow(row) {
    return activeManager(row);
}
