import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
// Passwords everybody tries first (lower case). Short on purpose: the length and letter+digit rules do most of the work.
const COMMON = new Set(['password1234', 'password12345', 'passw0rd1234', 'qwerty123456', 'qwertyuiop12', 'admin1234567', 'administrator1', 'welcome12345', 'letmein12345', 'iloveyou1234', '123456789012', '1234567890ab', 'abcdefgh1234', 'abc123456789', 'changeme1234', 'changeme12345', 'sri-lanka1234', 'srilanka12345', 'university123', 'ullms12345678']);
export const STAFF_ROLES = ['admin', 'developer'];
const CACHE_MS = 15000;   // who the admin / developer is, remembered briefly so a page does not pay a query for it

export async function hashSecret(secret) {
    const salt = randomBytes(16).toString('hex');
    return { salt, hash: (await scrypt(String(secret), salt, 64)).toString('hex') };
}

export async function verifySecret(secret, salt, hash) {
    const expected = Buffer.from(String(hash), 'hex');
    const actual = await scrypt(String(secret), String(salt), 64);
    return expected.length === actual.length && timingSafeEqual(actual, expected);
}

function same(a, b) {
    const left = Buffer.from(String(a ?? '')), right = Buffer.from(String(b ?? ''));
    return left.length === right.length && timingSafeEqual(left, right);
}

// The .env values: the default sign-in of a role, used only while that role has no row in the database.
export function envDefaults(role, env = process.env) {
    return role === 'admin'
        ? { username: env.ADMIN_USERNAME || '', password: env.ADMIN_PASSWORD || '' }
        : { username: env.DEV_USERNAME || '', password: env.DEV_PASSWORD || '' };
}

// Rules for the details an admin or developer chooses. Returns a list of plain sentences (empty = acceptable).
export function checkNewCredentials({ role, username, password, otherUsername = '', env = process.env }) {
    const problems = [];
    const own = envDefaults(role, env);
    const other = envDefaults(role === 'admin' ? 'developer' : 'admin', env);
    if (typeof username !== 'string' || !/^[A-Za-z0-9._@-]{4,40}$/.test(username)) problems.push('The username must be 4–40 characters: letters, digits, dot, dash, underscore or @.');
    if (typeof password !== 'string' || password.length < 12 || password.length > 128) problems.push('The password must be 12–128 characters.');
    else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) problems.push('The password must contain at least one letter and one digit.');
    if (problems.length) return problems;
    if (COMMON.has(password.toLowerCase()) || new Set(password).size <= 3 || /^(?:0123456789|1234567890)+\d*$/.test(password) || password.toLowerCase().includes(username.toLowerCase())) problems.push('That password is too easy to guess. Use a long phrase that does not contain your username.');
    if (problems.length) return problems;
    if (same(username, own.username) || same(password, own.password)) problems.push('Choose a new username and a new password — the default ones from the server settings cannot be kept.');
    if (same(username, password)) problems.push('The password must not be the same as the username.');
    if (same(username.toLowerCase(), String(otherUsername).toLowerCase()) || same(username.toLowerCase(), other.username.toLowerCase())) problems.push('That username belongs to the other account type. Choose a different one.');
    if (same(password, other.password) || same(password, env.DEV_VERIFY_TOKEN)) problems.push('That password is used for something else on this server. Choose a different one.');
    return problems;
}

// Sign-in, "must change" flag and changes for the admin and the developer, on top of the credential store.
export function createStaffCredentials({ store }) {
    const cache = new Map();
    const forget = role => cache.delete(role);

    async function current(role) {
        const hit = cache.get(role);
        if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
        const row = await store.getStaffCredential(role);
        const value = row ? { username: row.username, mustChange: Boolean(row.must_change), fromDatabase: true }
            : { username: envDefaults(role).username || null, mustChange: false, fromDatabase: false };
        cache.set(role, { at: Date.now(), value });
        return value;
    }

    // { ok, username, mustChange } — the database row decides; the .env default is accepted ONLY while there is no row,
    // and then it is stored (hashed, must-change) so that the first sign-in already leads to choosing new details.
    async function authenticate(role, username, password) {
        const row = await store.getStaffCredential(role);
        if (row) {
            const passwordOk = await verifySecret(password ?? '', row.salt, row.hash);   // always computed: same time for a wrong username
            return same(username, row.username) && passwordOk ? { ok: true, username: row.username, mustChange: Boolean(row.must_change) } : { ok: false };
        }
        const defaults = envDefaults(role);
        if (!defaults.username || !defaults.password) return { ok: false, notConfigured: true };
        if (!(same(username, defaults.username) & same(password, defaults.password))) return { ok: false };
        const { salt, hash } = await hashSecret(defaults.password);
        await store.insertStaffCredentialIfMissing(role, { username: defaults.username, salt, hash });
        forget(role);
        return { ok: true, username: defaults.username, mustChange: true };
    }

    async function verifyCurrentPassword(role, password) {
        const row = await store.getStaffCredential(role);
        return Boolean(row) && await verifySecret(password ?? '', row.salt, row.hash);
    }

    // { ok:true } | { ok:false, wrongPassword:true } | { ok:false, problems:[…] }
    async function change(role, { currentPassword, username, password, otherUsername }) {
        if (!await verifyCurrentPassword(role, currentPassword)) return { ok: false, wrongPassword: true };
        const problems = checkNewCredentials({ role, username, password, otherUsername });
        if (problems.length) return { ok: false, problems };
        const { salt, hash } = await hashSecret(password);
        await store.saveStaffCredential(role, { username, salt, hash });
        forget(role);
        return { ok: true };
    }

    async function reset(role) {
        const removed = await store.deleteStaffCredential(role);
        forget(role);
        return removed;
    }

    return {
        authenticate, change, reset, verifyCurrentPassword, forget,
        // True while the role still signs in with the .env default (no row yet, or the row still has to be changed).
        usingDefaults: async role => { const c = await current(role); return !c.fromDatabase || c.mustChange; },
        currentUsername: async role => (await current(role)).username,
        mustChange: async role => (await current(role)).mustChange
    };
}
