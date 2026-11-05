import { getCookie } from './html.js';

// True when the request carries a valid admin session cookie. Used by server.js and every pages/team/admin/*.jsx page.
export async function isAdminAuthenticated(req, store) {
    const token = getCookie(req, 'adminSessionToken');
    if (!token) return false;
    const username = await store.getSession(token, 'admin');
    return typeof username === 'string' && username === process.env.ADMIN_USERNAME;
}
