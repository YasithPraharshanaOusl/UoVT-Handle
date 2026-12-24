import { getCookie } from './html.js';
import { can } from './permissions.js';

// The admin's username: the database row (lib/staff-credentials.js) when there is one, otherwise the .env default.
export async function adminUsername(store) {
    return store.staffCredentials ? await store.staffCredentials.currentUsername('admin') : process.env.ADMIN_USERNAME;
}

// True while the admin still uses the default sign-in and has to choose their own (they may only open /team/admin/account).
export async function adminMustChange(store) {
    return Boolean(store.staffCredentials && await store.staffCredentials.mustChange('admin'));
}

// True when the request carries a valid admin session cookie (even before the first change of details).
export async function isAdminAuthenticated(req, store) {
    const token = getCookie(req, 'adminSessionToken');
    if (!token) return false;
    const username = await store.getSession(token, 'admin');
    return typeof username === 'string' && username === await adminUsername(store);
}

// Select the sign-in destination only; this does not authorize access.
export async function adminSignInDestination(req, store, fallback) {
    return await isAdminAuthenticated(req, store) ? '/team/admin/login' : fallback;
}

// A valid admin session AND the details are no longer the defaults. Every admin page and API goes through this (via adminMay).
export async function adminReady(req, store) {
    return await isAdminAuthenticated(req, store) && !await adminMustChange(store);
}

// ROLE-01: a ready admin session AND the permission table lists the admin role for this capability (lib/permissions.js).
// Pages and routes ask this with a capability name instead of asking "is this the admin?" themselves.
export async function adminMay(req, store, capability) {
    return can('admin', capability) && await adminReady(req, store);
}
