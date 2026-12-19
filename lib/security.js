import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { pageTitle } from './ui-config.js';
import { databaseIdentity } from './db-env.js';

const DEVICE_COOKIE = 'deviceId';
const DEVICE_COOKIE_MAX_AGE = 63072000; // 2 years
const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const BLOCK_CACHE_MS = 15000;

// ipThreshold: failures from one network address before it is temporarily slowed down (kept high because a
// whole campus can share one address). deviceThreshold: failures from one browser/device before a temporary
// cool-down. deviceBlockAt: failures from one device before it is blocked until a developer/admin unblocks it.
const SCOPES = {
    student: { ipThreshold: 30, deviceThreshold: 5, deviceBlockAt: 10, alertAudience: 'admin' },
    admin: { ipThreshold: 8, deviceThreshold: 3, deviceBlockAt: 6, alertAudience: 'developer' },
    staff: { ipThreshold: 8, deviceThreshold: 3, deviceBlockAt: 8, alertAudience: 'admin' },
    developer: { ipThreshold: 5, deviceThreshold: 3, deviceBlockAt: 3, alertAudience: 'developer' }
};

export function createSecurity(store, { mailService = null } = {}) {
    const blockCache = new Map();
    let rateSettings = { value: null, expires: 0 };

    let processSecret = '';
    function secret() {
        if (process.env.SECURITY_HASH_SECRET) return process.env.SECURITY_HASH_SECRET;
        const material = [databaseIdentity(), process.env.ADMIN_PASSWORD || '', process.env.DEV_VERIFY_TOKEN || ''];
        // Nothing private is set (a fresh local install: the built-in local MySQL, no admin password yet): a fixed text would be a secret anyone can compute,
        // so this one server process uses a random one instead (hashes then change on restart, which only matters for rate-limit counters and similar).
        if (!material.some(Boolean)) return processSecret ||= randomBytes(32).toString('hex');
        // Stable, private fallback so every serverless instance derives the same hashes.
        return createHash('sha256').update(material.join('|')).digest('hex');
    }

    function hash(label, value) {
        return createHmac('sha256', secret()).update(label + ':' + value).digest('hex');
    }

    // A stateless CSRF token is tied to a route family and the signed-in identity.
    // The random nonce prevents token prediction; HMAC binds it to this server's private secret.
    function createCsrfToken(scope = 'public') {
        const nonce = randomBytes(24).toString('base64url');
        return `${nonce}.${hash('csrf:' + String(scope), nonce)}`;
    }
    function verifyCsrfToken(token, scope = 'public') {
        if (typeof token !== 'string' || token.length > 256) return false;
        const match = /^([A-Za-z0-9_-]{32})\\.([a-f0-9]{64})$/.exec(token);
        return Boolean(match && safeEqual(match[2], hash('csrf:' + String(scope), match[1])));
    }

    function parseCookies(req) {
        const cookies = {};
        for (const part of (req.headers?.cookie || '').split(';')) {
            const index = part.indexOf('=');
            if (index < 1) continue;
            cookies[part.slice(0, index).trim()] = part.slice(index + 1).trim();
        }
        return cookies;
    }

    function isSecureRequest(req) {
        return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
    }

    function appendCookie(res, cookie) {
        const previous = res.getHeader('Set-Cookie');
        res.setHeader('Set-Cookie', [].concat(previous || [], cookie));
    }

    function getClientIp(req) {
        return req.ip || req.socket?.remoteAddress || 'unknown';
    }

    // Identifies the visiting browser. A random id is stored in a long-lived HttpOnly cookie; only an HMAC of
    // it is ever stored in the database. The cookie is added to the response when the headers are written, so
    // it cannot be overwritten by pages that set their own Set-Cookie header.
    function identify(req, res) {
        if (req.device) return req.device;
        const existing = parseCookies(req)[DEVICE_COOKIE];
        let deviceId = DEVICE_ID_PATTERN.test(existing || '') ? existing : null;
        if (!deviceId) {
            deviceId = randomBytes(32).toString('base64url');
            if (res) {
                const cookie = `${DEVICE_COOKIE}=${deviceId}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${DEVICE_COOKIE_MAX_AGE}${isSecureRequest(req) ? '; Secure' : ''}`;
                const writeHead = res.writeHead;
                res.writeHead = function (...args) {
                    if (!res.headersSent) appendCookie(res, cookie);
                    res.writeHead = writeHead;
                    return writeHead.apply(this, args);
                };
            }
        }
        req.device = {
            deviceHash: hash('device', deviceId),
            ipHash: hash('ip', getClientIp(req))
        };
        return req.device;
    }

    async function isBlocked(deviceHash) {
        const cached = blockCache.get(deviceHash);
        if (cached && cached.expires > Date.now()) return cached.blocked;
        const blocked = await store.isDeviceBlocked(deviceHash);
        blockCache.set(deviceHash, { blocked, expires: Date.now() + BLOCK_CACHE_MS });
        if (blockCache.size > 5000) blockCache.clear();
        return blocked;
    }

    function renderBlockedPage(reference) {
        return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${pageTitle('Access blocked')}</title><link href="/css/global.css" rel="stylesheet"></head>
<body><main class="setup-message"><p class="account-eyebrow">SECURITY BLOCK</p><h1>This device has been blocked.</h1><p>Too many suspicious or failed sign-in attempts came from this browser, so access has been stopped to protect the platform.</p><p>If you are a student and this is a mistake, contact the site administrators and quote reference <strong>${reference}</strong>.</p></main></body></html>`;
    }

    // Express middleware: refuses every dynamic page to a blocked device.
    async function deviceGate(req, res, next) {
        try {
            const { deviceHash } = identify(req, res);
            if (await isBlocked(deviceHash)) {
                res.setHeader('Cache-Control', 'no-store');
                return res.status(403).send(renderBlockedPage(deviceHash.slice(0, 8)));
            }
        } catch (error) {
            console.error('Device check failed:', error.code || error.message);
            // Plain page views may continue, but sign-in and team actions must not skip a block check that could not run.
            if (req.method !== 'GET' && req.method !== 'HEAD' && /^\/(account|team)(\/|$)/.test(req.path)) {
                res.setHeader('Retry-After', '30');
                return res.status(503).send('Security check is temporarily unavailable. Please try again in a moment.');
            }
        }
        return next();
    }

    async function blockDevice(deviceHash, reason, blockedBy, options = {}) {
        await store.setDeviceBlocked(deviceHash, true, reason, blockedBy, options);
        blockCache.delete(deviceHash);
        await store.recordSecurityEvent({
            eventType: options.auto ? 'device_auto_blocked' : 'device_blocked', severity: 'warning',
            actor: blockedBy, subject: options.username || null, deviceHash, detail: reason
        });
    }

    async function unblockDevice(deviceHash, unblockedBy) {
        await store.setDeviceBlocked(deviceHash, false, null, unblockedBy);
        blockCache.delete(deviceHash);
        await store.recordSecurityEvent({
            eventType: 'device_unblocked', actor: unblockedBy, deviceHash, detail: 'Device unblocked.'
        });
    }

    function clearBlockCache() {
        blockCache.clear();
    }

    async function checkThrottle(req, scope) {
        const { deviceHash, ipHash } = identify(req);
        const [byIp, byDevice] = await Promise.all([
            store.getAuthThrottle(`ip:${scope}:${ipHash}`),
            store.getAuthThrottle(`device:${scope}:${deviceHash}`)
        ]);
        const retryAfter = Math.max(byIp?.retry_after || 0, byDevice?.retry_after || 0);
        return { blocked: retryAfter > 0, retryAfter };
    }

    function describeWait(seconds) {
        if (seconds >= 3600) return `${Math.ceil(seconds / 3600)} hour(s)`;
        if (seconds >= 60) return `${Math.ceil(seconds / 60)} minute(s)`;
        return `${seconds} second(s)`;
    }

    // Records a failed sign-in. Returns { deviceBlocked, retryAfter }.
    async function recordFailure(req, scope, { username = null, detail = 'Failed sign-in attempt.' } = {}) {
        const rules = SCOPES[scope];
        const { deviceHash, ipHash } = identify(req);
        const [ipResult, deviceResult] = await Promise.all([
            store.recordAuthFailure(scope, `ip:${scope}:${ipHash}`, rules.ipThreshold),
            store.recordAuthFailure(scope, `device:${scope}:${deviceHash}`, rules.deviceThreshold)
        ]);
        await store.recordSecurityEvent({
            eventType: `${scope}_login_failed`, severity: 'warning', subject: username, deviceHash, detail
        });
        let deviceBlocked = false;
        if ((deviceResult?.failure_count || 0) >= rules.deviceBlockAt) {
            deviceBlocked = true;
            await blockDevice(
                deviceHash,
                `Automatically blocked after ${deviceResult.failure_count} failed ${scope} sign-in attempts`,
                'system', { auto: true, username }
            );
            await raiseAlert(scope, 'Device blocked after repeated failed sign-ins',
                `A device (ref ${deviceHash.slice(0, 8)}) was blocked after ${deviceResult.failure_count} failed ${scope} sign-in attempts.`,
                `device-block-${deviceHash.slice(0, 8)}`);
        }
        return {
            deviceBlocked,
            retryAfter: Math.max(ipResult?.retry_after || 0, deviceResult?.retry_after || 0)
        };
    }

    async function recordSuccess(req, scope) {
        const { deviceHash } = identify(req);
        // Only the device counter is reset; the shared-address counter decays on its own so a bot with one valid
        // account cannot keep wiping it.
        await store.clearAuthThrottles([`device:${scope}:${deviceHash}`]);
    }

    async function raiseAlert(scope, title, message, dedupeKey) {
        const audience = SCOPES[scope].alertAudience;
        await store.createNotification({
            audience, kind: 'security-alert', severity: 'critical', title, message, dedupeKey
        });
        if (scope === 'developer' && process.env.DEV_EMAIL && mailService) {
            try {
                await mailService.sendSecurityAlert(process.env.DEV_EMAIL, title, message);
            } catch (error) {
                console.error('Developer security email failed:', error.code || 'SMTP_ERROR');
            }
        }
    }

    // Sign-in, reset and similar scopes must keep some limit even when the database check is down.
    const STRICT_SCOPES = new Set(['student-login', 'student-signup', 'password-reset', 'password-reset-submit', 'verification-resend', 'admin-login', 'staff-login', 'developer-login']);
    const fallbackHits = new Map(); // `${scope}:${ip}` -> { count, resetAt }  (per server instance, only used while the database is failing)
    function fallbackAllows(scope, ipHash, maximum, windowSeconds) {
        const key = `${scope}:${ipHash}`, now = Date.now();
        let entry = fallbackHits.get(key);
        if (!entry || entry.resetAt < now) {
            entry = { count: 0, resetAt: now + windowSeconds * 1000 };
            fallbackHits.set(key, entry);
            if (fallbackHits.size > 5000) for (const [k, v] of fallbackHits) { if (v.resetAt < now) fallbackHits.delete(k); }
        }
        entry.count += 1;
        return entry.count <= Math.max(3, Math.ceil(maximum / 4)) ? true : Math.ceil((entry.resetAt - now) / 1000);
    }

    // Busy scopes are counted in this server instance's memory instead of the database. The general "api" scope sees every
    // /api request, and the chat pollers fire every few seconds: as database writes they would use up the free-tier
    // connection pool long before 100-200 people are online. Memory counting is per instance (one Vercel function copy), which
    // is plenty to stop one address flooding; anything security-sensitive (sign-in, sign-up, chat messages) stays in the database.
    const MEMORY_ONLY_SCOPES = new Set(['api', 'workspace-message-poll']);
    const memoryHits = new Map(); // `${scope}:${ip}` -> { count, resetAt }
    function memoryAllows(scope, ipHash, maximum, windowSeconds) {
        const key = `${scope}:${ipHash}`, now = Date.now();
        let entry = memoryHits.get(key);
        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowSeconds * 1000 };
            memoryHits.set(key, entry);
            if (memoryHits.size > 20000) for (const [k, v] of memoryHits) { if (v.resetAt <= now) memoryHits.delete(k); }
        }
        entry.count += 1;
        return entry.count <= maximum ? true : Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    }

    // Fixed-window request limit per network address. Answers 429 and returns false when exceeded.
    async function rateLimit(req, res, scope, maximum, windowSeconds) {
        try {
            const { ipHash } = identify(req, res);
            if (MEMORY_ONLY_SCOPES.has(scope)) {
                let limit = { maximum, windowSeconds };
                if (scope === 'api' && rateSettings.expires < Date.now()) {
                    const settings = await store.getSystemSettings().catch(() => null);
                    rateSettings = {
                        value: settings ? {
                            maximum: Number(settings.rateLimitApi) || maximum,
                            windowSeconds: Number(settings.rateLimitWindowSeconds) || windowSeconds
                        } : null,
                        expires: Date.now() + 10000
                    };
                }
                if (scope === 'api' && rateSettings.value) limit = rateSettings.value;
                const verdict = memoryAllows(scope, ipHash, limit.maximum, limit.windowSeconds);
                if (verdict === true) return true;
                res.setHeader('Retry-After', String(verdict));
                res.status(429).send('Too many requests. Please wait a little and try again.');
                return false;
            }
            if (scope === 'api' && rateSettings.expires < Date.now()) {
                const settings = await store.getSystemSettings().catch(() => null);
                rateSettings = {
                    value: settings ? {
                        maximum: Number(settings.rateLimitApi) || maximum,
                        windowSeconds: Number(settings.rateLimitWindowSeconds) || windowSeconds
                    } : null,
                    expires: Date.now() + 10000
                };
            }
            const effective = scope === 'api' && rateSettings.value ? rateSettings.value : { maximum, windowSeconds };
            const result = await store.consumeRequestLimit(scope, ipHash, effective.maximum, effective.windowSeconds);
            if (result.allowed) return true;
            res.setHeader('Retry-After', String(result.retryAfter));
            res.status(429).send('Too many requests. Please wait a little and try again.');
            return false;
        } catch (error) {
            console.error('Rate limit check failed:', error.code || error.message);
            if (!STRICT_SCOPES.has(scope)) return true; // general API traffic keeps working
            // Sensitive scope: fall back to a stricter in-memory limit instead of switching protection off.
            let ipHash = 'unknown';
            try { ipHash = identify(req, res).ipHash; } catch { /* keep default */ }
            const verdict = fallbackAllows(scope, ipHash, maximum, windowSeconds);
            if (verdict === true) return true;
            res.setHeader('Retry-After', String(verdict));
            res.status(429).send('Too many requests. Please wait a little and try again.');
            return false;
        }
    }

    function safeEqual(value, expected) {
        if (typeof value !== 'string' || typeof expected !== 'string' || !expected) return false;
        const left = createHash('sha256').update(value).digest();
        const right = createHash('sha256').update(expected).digest();
        return timingSafeEqual(left, right);
    }

    // Blocks cross-site form posts (CSRF). Modern browsers say where a request came from (Sec-Fetch-Site and Origin);
    // older ones are checked with Origin or Referer. Requests with none of these headers are not from a browser form.
    function isSameSiteRequest(headers) {
        const fetchSite = headers['sec-fetch-site'];
        if (fetchSite && !['same-origin', 'none'].includes(fetchSite)) return false;
        const source = headers.origin || (fetchSite ? '' : headers.referer);
        if (!source) {
            // Browsers always say where a POST came from (Sec-Fetch-Site or Origin). A request that carries cookies but says
            // nothing is not a normal browser form, so it is refused. Cookie-less clients (cron, curl) are unaffected.
            return fetchSite ? true : !headers.cookie;
        }
        try { return new URL(source).host === headers.host; } catch { return false; }
    }

    function sameOriginGuard(req, res, next) {
        if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
        if (!isSameSiteRequest(req.headers)) {
            // An API caller gets JSON like everywhere else in the API; a form post keeps the plain text.
            if (/^\/(?:api|team\/(?:admin|develop)\/api)(?:\/|$)/.test(req.path)) return res.status(403).json({ error: 'Cross-site requests are not allowed.', code: 'API_CROSS_SITE', requestId: req.id || null });
            return res.status(403).send('Cross-site requests are not allowed.');
        }
        return next();
    }

    return {
        SCOPES, hash, createCsrfToken, verifyCsrfToken, parseCookies, isSecureRequest, appendCookie, getClientIp, identify, deviceGate,
        isBlocked, blockDevice, unblockDevice, clearBlockCache, checkThrottle, describeWait,
        recordFailure, recordSuccess, raiseAlert, rateLimit, safeEqual, sameOriginGuard, isSameSiteRequest
    };
}
