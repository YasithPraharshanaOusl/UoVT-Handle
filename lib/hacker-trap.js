// Hacker trap (honeypot). Real visitors never ask for /wp-login.php, /.env or /phpmyadmin; scanners and bots do.
// Every such request is logged (event "trap_hit"), slowed down, and repeated offenders are blocked.
// The hits are listed on the developer page /team/develop/hall ("Hacker hall").
//
// Add a bait path:  put it in PROBE_PREFIXES (starts-with) or PROBE_EXTENSIONS (file ending) below.
// Keep real paths of this site OUT of these lists (there is a test for the common ones).
//
// Escalation (numbers are easy to change):
//   every hit            -> logged, answered 404/400 after a short delay
//   IP_JAIL_AT hits      -> that network address is "jailed" for 5+ minutes, but ONLY for visitors with no device
//                           cookie (bots/scanners). Students who already visited keep working, even on a shared campus address.
//   DEVICE_BLOCK_AT hits -> that device (cookie) is blocked like a failed-login block; a developer can unblock it.
const PROBE_PREFIXES = [
    '/.env', '/.git', '/.svn', '/.hg', '/.aws', '/.ssh', '/.vscode', '/.idea', '/.ds_store', '/.htaccess', '/.htpasswd',
    '/wp-', '/wordpress', '/xmlrpc', '/phpmyadmin', '/pma', '/myadmin', '/adminer', '/administrator', '/cgi-bin',
    '/vendor/', '/server-status', '/server-info', '/actuator', '/solr', '/jenkins', '/manager/html', '/boaform', '/hnap1',
    '/owa', '/ecp', '/telescope', '/_profiler', '/id_rsa', '/docker-compose', '/package.json', '/composer.json',
    '/lib/', '/mongodb/', '/supabase/', '/node_modules/', '/api-docs', '/swagger',
    // bait: listed in robots.txt as "Disallow", so only bots that ignore robots.txt will ever ask for them
    '/old-admin', '/private-files', '/backup-db', '/staff-passwords'
];
const PROBE_EXTENSIONS = /\.(php\d?|phtml|asp|aspx|jsp|jspx|cgi|pl|env|bak|old|orig|swp|sql|tar|tgz|gz|zip|7z|rar|ini|ya?ml|log|pem|key)$/i;
const PAYLOADS = [
    /\.\.[\\/]/, /\/etc\/passwd/i, /\/proc\/self/i, /<script/i, /union(\s|\+|%20)+select/i, /'\s*or\s*'?1'?\s*=\s*'?1/i,
    /\$\{jndi:/i, /base64_decode\(/i, /;\s*(wget|curl)\s/i
];
const EXEMPT = ['/.well-known/', '/healthz'];

export const IP_JAIL_AT = 4;
export const DEVICE_BLOCK_AT = 3;

function decode(value) {
    let text = String(value || '');
    for (let i = 0; i < 2; i += 1) {
        try { const next = decodeURIComponent(text); if (next === text) break; text = next; } catch { break; }
    }
    return text;
}

// Pure function (easy to test): is this URL a probe, a payload, or normal?  -> 'probe' | 'payload' | null
export function classifyRequest(rawUrl) {
    const url = String(rawUrl || '');
    const qIndex = url.indexOf('?');
    const path = decode(qIndex === -1 ? url : url.slice(0, qIndex)).toLowerCase();
    if (EXEMPT.some(prefix => path.startsWith(prefix))) return null;
    if (PROBE_PREFIXES.some(prefix => path.startsWith(prefix)) || PROBE_EXTENSIONS.test(path)) return 'probe';
    const whole = decode(url);
    if (PAYLOADS.some(pattern => pattern.test(whole))) return 'payload';
    return null;
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const DEVICE_COOKIE_PATTERN = /(?:^|;\s*)deviceId=[A-Za-z0-9_-]{43}(?:;|$)/;

const TRAP_WRITES_PER_MINUTE = 20; // database writes one address can cause per minute; beyond that hits are only answered, not stored

export function createHackerTrap({ security, store }) {
    const budget = new Map(); // ipHash -> { n, resetAt }
    const spend = ipHash => {
        const now = Date.now();
        let entry = budget.get(ipHash);
        if (!entry || entry.resetAt < now) {
            entry = { n: 0, resetAt: now + 60000 };
            budget.set(ipHash, entry);
            if (budget.size > 5000) for (const [key, value] of budget) { if (value.resetAt < now) budget.delete(key); }
        }
        entry.n += 1;
        return entry.n <= TRAP_WRITES_PER_MINUTE;
    };
    const jail = new Map(); // ipHash -> time (ms) until which cookie-less visitors from that address are refused

    // Cheap, no database: refuses cookie-less visitors from a jailed address.
    function jailGate(req, res, next) {
        if (!jail.size) return next();
        const { ipHash } = security.identify(req, res); // pass res so a new visitor still gets the device cookie
        const until = jail.get(ipHash);
        if (!until) return next();
        if (until < Date.now()) { jail.delete(ipHash); return next(); }
        if (DEVICE_COOKIE_PATTERN.test(req.headers.cookie || '') || EXEMPT.some(prefix => req.path.startsWith(prefix))) return next();
        res.setHeader('Retry-After', String(Math.ceil((until - Date.now()) / 1000)));
        return res.status(429).type('text/plain').send('Too many suspicious requests. Please wait and try again.');
    }

    async function trapGate(req, res, next) {
        const kind = classifyRequest(req.originalUrl || req.url);
        if (!kind) return next();
        let delay = 400;
        try {
            const { deviceHash, ipHash } = security.identify(req, res);
            if (!spend(ipHash)) { // flood from one address: answer cheaply, no database work, no long wait
                return res.status(kind === 'payload' ? 400 : 404).type('text/plain').send(kind === 'payload' ? 'Bad request.' : 'Not found.');
            }
            const source = 'ip:' + ipHash.slice(0, 12);
            const shown = decode(req.path).replace(/[^\x20-\x7e]/g, '?').slice(0, 150);
            await store.recordSecurityEvent({ eventType: 'trap_hit', severity: 'warning', subject: source, deviceHash, detail: `${req.method} ${shown} (${kind})` });
            // Payload-looking text in a query string (a search box, a pasted link) can come from a real student, so only
            // real probe paths count towards blocking the device.
            const [byIp, byDevice] = await Promise.all([
                store.recordAuthFailure('trap', `ip:trap:${ipHash}`, IP_JAIL_AT),
                kind === 'probe' ? store.recordAuthFailure('trap', `device:trap:${deviceHash}`, DEVICE_BLOCK_AT) : null
            ]);
            if ((byIp?.retry_after || 0) > 0) {
                jail.set(ipHash, Date.now() + byIp.retry_after * 1000);
                if (jail.size > 2000) jail.clear();
            }
            delay = Math.min(2000, 400 * Math.max(1, byDevice?.failure_count || 1));
            if ((byDevice?.failure_count || 0) >= DEVICE_BLOCK_AT) {
                await security.blockDevice(deviceHash, `Trap: ${byDevice.failure_count} probe requests (last: ${shown.slice(0, 60)})`, 'system', { auto: true });
                await security.raiseAlert('developer', 'Scanner blocked by the hacker trap',
                    `A device (ref ${deviceHash.slice(0, 8)}) was blocked after ${byDevice.failure_count} probe requests. See the Hacker hall.`, `trap-${deviceHash.slice(0, 8)}`);
            }
        } catch (error) {
            console.error('Hacker trap error:', error.code || error.message); // never let the trap break a request
        }
        await sleep(delay);
        return res.status(kind === 'payload' ? 400 : 404).type('text/plain').send(kind === 'payload' ? 'Bad request.' : 'Not found.');
    }

    return { jailGate, trapGate, jail };
}
