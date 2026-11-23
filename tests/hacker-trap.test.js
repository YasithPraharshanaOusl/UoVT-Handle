// Run with:  npm test
// Hacker trap (lib/hacker-trap.js) and the cross-site request check (lib/security.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyRequest, createHackerTrap, DEVICE_BLOCK_AT } from '../lib/hacker-trap.js';
import { createSecurity } from '../lib/security.js';

test('scanner paths and attack strings are caught', () => {
    for (const url of ['/.env', '/wp-login.php', '/WP-ADMIN/setup.php', '/phpmyadmin/', '/index.php', '/backup.sql', '/old-admin/', '/.git/config', '/%2e%65nv', '/vendor/phpunit/x'])
        assert.equal(classifyRequest(url), 'probe', url);
    for (const url of ['/services?q=../../etc/passwd', '/about?x=%3Cscript%3E', '/services?q=1%20union%20select%20*', '/?a=${jndi:ldap://x}'])
        assert.equal(classifyRequest(url), 'payload', url);
});

test('every real page of the site is left alone', () => {
    for (const url of ['/', '/about', '/services?department=3', '/contact', '/privacy', '/account/login', '/account/settings', '/login', '/healthz', '/sitemap.xml', '/robots.txt',
        '/css/global.css?v=ab12', '/js/team-ui.js', '/team', '/team/admin/login', '/team/admin/dashboard', '/team/develop/hall', '/team/support/c/12/reply',
        '/api/support/status', '/api/cron/backup', '/.well-known/security.txt', '/manifest.webmanifest', '/services?q=data+structures'])
        assert.equal(classifyRequest(url), null, url);
});

test('repeated probes block the device and jail cookie-less visitors from that address', async () => {
    const events = []; const blocked = []; const counts = new Map();
    const store = {
        recordSecurityEvent: async e => { events.push(e); },
        recordAuthFailure: async (scope, id, threshold) => { const n = (counts.get(id) || 0) + 1; counts.set(id, n); return { failure_count: n, retry_after: n >= threshold ? 300 : 0 }; },
        setDeviceBlocked: async (hash, on) => { if (on) blocked.push(hash); },
        createNotification: async () => {}
    };
    const security = createSecurity(store);
    const trap = createHackerTrap({ security, store });
    const mkReq = (url, cookie = '') => ({ method: 'GET', originalUrl: url, url, path: url.split('?')[0], headers: { cookie }, socket: { remoteAddress: '203.0.113.9' } });
    const mkRes = () => { const r = { code: 0, headers: {}, getHeader() {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, type() { return this; }, send() { return this; } }; return r; };
    const deviceId = 'A'.repeat(43);
    let last;
    for (let i = 0; i < DEVICE_BLOCK_AT; i += 1) { last = mkRes(); await trap.trapGate(mkReq('/wp-login.php', `deviceId=${deviceId}`), last, () => assert.fail('must not pass')); assert.equal(last.code, 404); }
    assert.equal(events.filter(e => e.eventType === 'trap_hit').length, DEVICE_BLOCK_AT);
    assert.equal(blocked.length, 1);
    await trap.trapGate(mkReq('/x.php'), mkRes(), () => {}); // 4th hit from the same address: now jailed
    let passed = false;
    const jailedRes = mkRes(); trap.jailGate(mkReq('/about'), jailedRes, () => { passed = true; });
    assert.equal(passed, false); assert.equal(jailedRes.code, 429);          // no cookie -> refused
    passed = false; trap.jailGate(mkReq('/about', `deviceId=${deviceId}`), mkRes(), () => { passed = true; });
    assert.equal(passed, true);                                              // returning student -> still works
    passed = false; trap.jailGate(mkReq('/healthz'), mkRes(), () => { passed = true; });
    assert.equal(passed, true);
    passed = false; trap.trapGate(mkReq('/about'), mkRes(), () => { passed = true; }); // normal pages pass the trap
    assert.equal(passed, true);
});

test('cross-site form posts are refused, same-site ones pass', () => {
    const { isSameSiteRequest } = createSecurity({});
    const host = 'ullms.example.lk';
    assert.equal(isSameSiteRequest({ host, origin: `https://${host}` }), true);
    assert.equal(isSameSiteRequest({ host, origin: 'https://evil.example' }), false);
    assert.equal(isSameSiteRequest({ host, origin: 'null' }), false);
    assert.equal(isSameSiteRequest({ host, 'sec-fetch-site': 'cross-site' }), false);
    assert.equal(isSameSiteRequest({ host, 'sec-fetch-site': 'same-site', origin: `https://${host}` }), false);
    assert.equal(isSameSiteRequest({ host, 'sec-fetch-site': 'same-origin' }), true);
    assert.equal(isSameSiteRequest({ host, referer: `https://${host}/account/login` }), true);   // older browser
    assert.equal(isSameSiteRequest({ host, referer: 'https://evil.example/x' }), false);
    assert.equal(isSameSiteRequest({ host }), true);                                             // not a browser form (curl, cron)
});

test('a request that carries cookies but no origin information is refused; cookie-less clients are not', () => {
    const { isSameSiteRequest } = createSecurity({});
    const host = 'example.test';
    assert.equal(isSameSiteRequest({ host, cookie: 'sessionToken=abc' }), false);
    assert.equal(isSameSiteRequest({ host, cookie: 'sessionToken=abc', 'sec-fetch-site': 'same-origin' }), true);
    assert.equal(isSameSiteRequest({ host }), true);
});
