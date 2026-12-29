import test from 'node:test';
import assert from 'node:assert/strict';
import { CONTENT_SECURITY_POLICY_REPORT_ONLY, setContentSecurityPolicy } from '../lib/content-security-policy.js';

const directives = new Map(CONTENT_SECURITY_POLICY_REPORT_ONLY.split('; ').map(directive => {
    const [name, ...sources] = directive.split(' ');
    return [name, sources];
}));

test('same-origin scripts and Cloudflare beacon are allowed without unsafe-eval', () => {
    for (const directive of ['script-src', 'script-src-elem']) {
        assert.deepEqual(directives.get(directive), ["'self'", "'unsafe-inline'", "'inline-speculation-rules'", 'https://static.cloudflareinsights.com']);
    }
    assert.ok(!CONTENT_SECURITY_POLICY_REPORT_ONLY.includes("'unsafe-eval'"));
});

test('same-origin API and Cloudflare RUM, service worker and Tigris audio are allowed by their respective directives', () => {
    assert.deepEqual(directives.get('connect-src'), ["'self'", 'https://cloudflareinsights.com', 'https://ullms-asset.t3.tigrisfiles.io']);
    assert.deepEqual(directives.get('worker-src'), ["'self'"]);
    assert.deepEqual(directives.get('media-src'), ["'self'", 'https://ullms-asset.t3.tigrisfiles.io']);
});

test('security policy stays report-only, does not append headers, and preserves document restrictions', () => {
    const headers = new Map();
    const response = { setHeader(name, value) { headers.set(name.toLowerCase(), value); } };
    setContentSecurityPolicy(response);
    setContentSecurityPolicy(response);
    assert.equal(headers.size, 1);
    assert.equal(headers.get('content-security-policy-report-only'), CONTENT_SECURITY_POLICY_REPORT_ONLY);
    assert.deepEqual(directives.get('frame-ancestors'), ["'none'"]);
    assert.deepEqual(directives.get('base-uri'), ["'self'"]);
    assert.deepEqual(directives.get('form-action'), ["'self'"]);
    assert.deepEqual(directives.get('default-src'), ["'self'"]);
});
