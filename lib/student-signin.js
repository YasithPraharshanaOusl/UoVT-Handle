// Student sign-in helpers with no page markup: the session cookie (name, lifetime, flags), starting a session, reading the
// signed-in username from a request, the system settings as the sign-in pages should see them (e-mail verification is switched
// off when no mail service is set up), and the password check. Moved out of pages/account.jsx unchanged (the functions only
// got `export`). They use the request, the response and the store they are given, so a test can hand in small fakes.
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { resolvePolicy } from './access-policy.js';

const scrypt = promisify(scryptCallback);
export const SESSION_TTL_SECONDS = 86400;

export async function startSession(username, req, res, store, trusted = false) {
    const token = randomBytes(32).toString('base64url');
    const ttl = trusted ? 30 * 86400 : SESSION_TTL_SECONDS;
    await store.createSession(token, username, 'student', ttl, {
        userAgent: req.headers['user-agent'],
        ipHash: req.app.locals.security.identify(req).ipHash
    });
    res.setHeader('Set-Cookie', makeSessionCookie(token, req, false, ttl));
}

export function makeSessionCookie(token, req, clear = false, maxAge = SESSION_TTL_SECONDS) {
    const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
    return `sessionToken=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${clear ? 0 : maxAge}${secure ? '; Secure' : ''}`;
}

export function getSessionToken(req) {
    const cookieHeader = req.headers?.cookie || '';
    const sessionCookie = cookieHeader.split(';').map(cookie => cookie.trim()).find(cookie => cookie.startsWith('sessionToken='));
    return sessionCookie ? sessionCookie.slice('sessionToken='.length) : '';
}

/** The admin's "Account page" switch (Student settings): Block, or a Temporary allowed window that has ended, closes the account area. */
export function accountAreaClosed(settings, now = Date.now()) {
    return resolvePolicy('account', { mode: settings?.accountPolicy, until: settings?.accountUntil }, now).effective === 'block';
}

export async function getSessionUsername(req, store) {
    const token = getSessionToken(req);
    if (!token) return null;
    const username = await store.getSession(token, 'student');
    if (!username) return null;
    const settings = await effectiveSettings(req, store);
    // A closed account area treats every student as signed out (pages and the student API alike); the sign-in page says why.
    if (accountAreaClosed(settings)) return null;
    if (!settings.emailVerificationRequired) return username;
    const user = await store.findUser(username);
    return user && (user.legacy || user.emailVerified === true) ? username : null;
}

// Mail is OPTIONAL. If an administrator asked for e-mail verification but no SMTP keys are configured
// (or sending is down), we do not block sign-up: verification is switched off for that request and the
// account waits for administrator approval instead.
export async function effectiveSettings(req, store) {
    const settings = await store.getSystemSettings();
    const mail = req?.app?.locals?.mailService;
    const mailReady = Boolean(mail && typeof mail.isConfigured === 'function' && mail.isConfigured());
    if (settings.emailVerificationRequired && !mailReady) {
        return { ...settings, emailVerificationRequired: false, requireAdminApproval: true, mailFallback: true };
    }
    return settings;
}

export async function verifyPassword(password, user) {
    const expectedHash = Buffer.from(user.passwordHash, 'hex');
    if (expectedHash.length !== 64) return false;
    const actualHash = await scrypt(password, user.salt, 64);
    return timingSafeEqual(actualHash, expectedHash);
}
