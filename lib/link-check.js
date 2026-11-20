// Checks one resource link from the server. Because the address is typed by an admin and the server fetches it, this must not become a way to reach
// the server's own network: only https, and every address the host name resolves to must be a public one. The connection is made to the address that
// was checked (not looked up again), and every redirect is checked the same way.
import dns from 'node:dns/promises';
import https from 'node:https';
import net from 'node:net';

export const CHECK_TIMEOUT_MS = 8000;
export const MAX_REDIRECTS = 3;
const USER_AGENT = 'StudentLearningSpace-LinkCheck/1.0';

/** True for an address that is not on the public internet (loopback, private, link-local, shared, multicast, documentation, unspecified). */
export function isPrivateAddress(address) {
    const family = net.isIP(address);
    if (family === 4) {
        const [a, b, c] = address.split('.').map(Number);
        return a === 0 || a === 10 || a === 127 || a >= 224
            || (a === 100 && b >= 64 && b <= 127)
            || (a === 169 && b === 254)
            || (a === 172 && b >= 16 && b <= 31)
            || (a === 192 && b === 0 && (c === 0 || c === 2))
            || (a === 192 && b === 168)
            || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100)))
            || (a === 203 && b === 0 && c === 113);
    }
    if (family === 6) {
        const text = address.toLowerCase();
        const mapped = text.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
        if (mapped) return isPrivateAddress(mapped[1]);
        if (text === '::' || text === '::1') return true;
        return /^f[cd]/.test(text) || /^fe[89ab]/.test(text) || /^ff/.test(text) || text.startsWith('2001:db8');
    }
    return true; // not an address at all: refuse
}

// "The name does not exist" only means something when the server itself can look names up. One well-known name is tried (and the answer kept for a minute),
// so a server without internet does not mark every link as broken.
let onlineUntil = 0;
export const forgetOnlineCheck = () => { onlineUntil = 0; };
async function serverIsOnline(lookup) {
    if (Date.now() < onlineUntil) return true;
    try { await lookup('example.com', { all: true }); onlineUntil = Date.now() + 60000; return true; } catch { return false; }
}

/** The addresses a host resolves to, or throws when it has none. A literal address is its own answer. */
async function resolveHost(host, lookup) {
    if (net.isIP(host)) return [{ address: host, family: net.isIP(host) }];
    const answers = await lookup(host, { all: true, verbatim: true });
    if (!answers.length) throw Object.assign(new Error('no address'), { code: 'ENOTFOUND' });
    return answers;
}

function requestOnce(url, address, family, method, timeoutMs, request) {
    return new Promise(resolve => {
        const req = request({
            protocol: 'https:', hostname: url.hostname, port: url.port || 443, path: `${url.pathname}${url.search}`, method,
            servername: net.isIP(url.hostname) ? undefined : url.hostname,
            headers: { 'User-Agent': USER_AGENT, Accept: '*/*', Range: 'bytes=0-0' },
            // The connection goes to the address that was checked, whatever the name would resolve to a moment later.
            lookup: (_host, _options, callback) => callback(null, address, family),
            timeout: timeoutMs
        }, response => { response.destroy(); resolve({ status: response.statusCode, location: response.headers.location }); });
        req.on('timeout', () => { req.destroy(); resolve({ error: 'timeout' }); });
        req.on('error', error => resolve({ error: error.code || 'error' }));
        req.end();
    });
}

/**
 * Check one address. Answers { status: 'ok' | 'broken' | 'unsure', code, note }.
 * ok = it answered; broken = the page is gone (404 / 410) or the site does not exist; unsure = blocked, slow or an unusual answer (many sites refuse robots).
 */
export async function checkLink(rawUrl, { lookup = dns.lookup, request = https.request, timeoutMs = CHECK_TIMEOUT_MS } = {}) {
    let url;
    try { url = new URL(rawUrl); } catch { return { status: 'broken', code: null, note: 'Not a valid address.' }; }
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        if (url.protocol !== 'https:') return { status: 'unsure', code: null, note: 'Only https addresses are checked.' };
        let answers;
        try { answers = await resolveHost(url.hostname.replace(/^\[|\]$/g, ''), lookup); } catch (error) {
            if ((error.code === 'ENOTFOUND' || error.code === 'ENODATA') && await serverIsOnline(lookup)) return { status: 'broken', code: null, note: 'The website name does not exist.' };
            return { status: 'unsure', code: null, note: 'The website name could not be looked up from the server.' };
        }
        if (answers.some(item => isPrivateAddress(item.address))) return { status: 'unsure', code: null, note: 'Skipped: the address is not on the public internet.' };
        const pick = answers[0];
        let answer = await requestOnce(url, pick.address, pick.family, 'HEAD', timeoutMs, request);
        // Some servers refuse HEAD; ask again the usual way before judging.
        if (!answer.error && [403, 405, 501].includes(answer.status)) answer = await requestOnce(url, pick.address, pick.family, 'GET', timeoutMs, request);
        if (answer.error) {
            if (answer.error === 'ECONNREFUSED' || answer.error === 'ENOTFOUND') return { status: 'broken', code: null, note: 'The website could not be reached.' };
            return { status: 'unsure', code: null, note: answer.error === 'timeout' ? 'The website was too slow to answer.' : 'The website could not be checked (' + answer.error + ').' };
        }
        const code = answer.status;
        if (code >= 300 && code < 400 && answer.location) {
            try { url = new URL(answer.location, url); } catch { return { status: 'unsure', code, note: 'The redirect address is not valid.' }; }
            continue;
        }
        if (code >= 200 && code < 400) return { status: 'ok', code, note: '' };
        if (code === 404 || code === 410) return { status: 'broken', code, note: 'The page was not found.' };
        return { status: 'unsure', code, note: 'The website answered ' + code + '; it may refuse automatic checks.' };
    }
    return { status: 'unsure', code: null, note: 'Too many redirects.' };
}
