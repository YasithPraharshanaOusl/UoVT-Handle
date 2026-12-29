// Shared report-only policy for public and authenticated pages.
// Keep existing inline scripts compatible until a separate nonce/hash migration is complete.
const scriptSources = "'self' 'unsafe-inline' 'inline-speculation-rules' https://static.cloudflareinsights.com";
export const CONTENT_SECURITY_POLICY_REPORT_ONLY = [
    "default-src 'self'",
    "img-src 'self' data: https:",
    "media-src 'self' https://ullms-asset.t3.tigrisfiles.io",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    'script-src ' + scriptSources,
    'script-src-elem ' + scriptSources,
    "worker-src 'self'",
    "connect-src 'self' https://cloudflareinsights.com https://ullms-asset.t3.tigrisfiles.io",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'"
].join('; ');

export function setContentSecurityPolicy(res) {
    // One app-owned policy, never append a second conflicting policy.
    // Same-origin API requests and /cdn-cgi/rum use connect-src; Tigris direct playback uses media-src and its cache download uses connect-src.
    res.setHeader('Content-Security-Policy-Report-Only', CONTENT_SECURITY_POLICY_REPORT_ONLY);
}
