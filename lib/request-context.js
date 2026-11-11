// Puts the request id (X-Request-Id) into every log line written while a request runs, and into every JSON error body
// (status 500 and above), so a screenshot or an error message from a student leads straight to one place in the log.
import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

export function currentRequestId() {
    return storage.getStore()?.id || '';
}

// Express middleware. It must run after the middleware that sets req.id.
export function requestContext(req, res, next) {
    storage.run({ id: req.id }, () => {
        const sendJson = res.json.bind(res);
        res.json = body => {
            if (res.statusCode >= 500 && body && typeof body === 'object' && !Array.isArray(body) && !('requestId' in body)) {
                body = { ...body, requestId: req.id };
            }
            return sendJson(body);
        };
        next();
    });
}

// Adds "[id] " in front of console.error and console.warn lines that are written during a request. Safe to call twice.
export function installRequestLogging(target = console) {
    if (target.__requestLogging) return target;
    for (const method of ['error', 'warn']) {
        const original = target[method].bind(target);
        target[method] = (...args) => {
            const id = currentRequestId();
            if (id) {
                const tag = `[${id}]`;
                if (typeof args[0] === 'string') {
                    if (!args[0].startsWith(tag)) args[0] = `${tag} ${args[0]}`;
                } else {
                    args.unshift(tag);
                }
            }
            return original(...args);
        };
    }
    Object.defineProperty(target, '__requestLogging', { value: true });
    return target;
}
