// Answers that keep the API honest: every /api address answers JSON, never an HTML page and never a stack trace.
//   apiNotFound   an address that is not an API route -> 404 JSON; a known address with the wrong method -> 405 JSON + Allow
//   apiErrors     a broken JSON body -> 400, a body that is too large -> 413, anything else -> 500, all as JSON with the request id
import { methodsFor } from './registry.js';

/** /api, /api/..., /team/admin/api/..., /team/develop/api/... */
export const API_PATH = /^\/(?:api|team\/(?:admin|develop|management)\/api)(?:\/|$)/;
export const isApiPath = path => API_PATH.test(String(path || ''));

function send(res, status, body) {
    res.setHeader('Cache-Control', 'no-store');
    if (!res.headersSent) res.status(status).json(body);
}

export function apiNotFound(req, res, next) {
    if (!isApiPath(req.path)) return next();
    const allowed = methodsFor(req.path);
    if (!allowed.length) {
        return send(res, 404, { error: 'This API route does not exist.', code: 'API_ROUTE_NOT_FOUND', method: req.method, path: String(req.path).slice(0, 200), docs: '/api', requestId: req.id || null });
    }
    const allow = [...allowed, 'OPTIONS'].join(', ');
    res.setHeader('Allow', allow);
    if (req.method === 'OPTIONS') return res.status(204).end();
    return send(res, 405, { error: `This API route does not accept ${req.method}.`, code: 'API_METHOD_NOT_ALLOWED', allow: allowed, docs: '/api', requestId: req.id || null });
}

// eslint-disable-next-line no-unused-vars
export function apiErrors(error, req, res, next) {
    if (!isApiPath(req.path)) return next(error);
    if (res.headersSent) return next(error);
    const status = Number.isInteger(error?.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
    if (error?.type === 'entity.parse.failed') return send(res, 400, { error: 'The request body is not valid JSON.', code: 'API_BAD_JSON', requestId: req.id || null });
    if (error?.type === 'entity.too.large') return send(res, 413, { error: 'The request body is too large.', code: 'API_BODY_TOO_LARGE', requestId: req.id || null });
    if (status < 500) return send(res, status, { error: 'The request could not be read.', code: 'API_BAD_REQUEST', requestId: req.id || null });
    console.error(`[${req.id || '-'}] API error on ${req.method} ${req.path}:`, error);
    return send(res, 500, { error: 'The API hit an unexpected problem. Quote the request id when you report it.', code: 'API_ERROR', requestId: req.id || null });
}
