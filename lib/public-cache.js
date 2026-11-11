// Edge cache rule for the six public pages (Home, About, Services, Contact, Privacy, Terms).
// A visitor with no session cookie gets one shared page that the host's CDN may keep for 60 s.
// Anyone with a session cookie (student, representative, support, admin, developer) gets `private, no-cache`.
export const PUBLIC_PAGE_CACHE = 'public, max-age=0, s-maxage=60, stale-while-revalidate=300';
export const PRIVATE_PAGE_CACHE = 'private, no-cache';
export const EDGE_CACHED_PATHS = new Set(['/', '/about', '/services', '/contact', '/privacy', '/terms']);

// Cookie names that mean "a person is signed in or half signed in". The device cookie is not one of them.
const SESSION_COOKIE_NAMES = /(?:^|;\s*)(?:sessionToken|staffSessionToken|adminSessionToken|devSessionToken|devChallenge)=/;

export function hasSessionCookie(req) {
    return SESSION_COOKIE_NAMES.test(String(req?.headers?.cookie || ''));
}

// True when this request may use the shared, cacheable page.
export function isEdgeCacheable(req) {
    if (!['GET', 'HEAD'].includes(req.method)) return false;
    if (hasSessionCookie(req)) return false;
    return EDGE_CACHED_PATHS.has(String(req.path || '/').replace(/\/+$/, '') || '/');
}

// Sets the Cache-Control header for a public page and tells server.js which kind of page this is.
export function applyPublicCache(req, res) {
    const shared = isEdgeCacheable(req);
    if (typeof res.setHeader === 'function') res.setHeader('Cache-Control', shared ? PUBLIC_PAGE_CACHE : PRIVATE_PAGE_CACHE);
    if (res.locals) res.locals.edgeCached = shared;
    return shared;
}
