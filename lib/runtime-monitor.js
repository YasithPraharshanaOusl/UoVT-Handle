const WINDOW_MS = 5 * 60 * 1000;
const MAX_SAMPLES = 500;

export function createRuntimeMonitor() {
    const requests = [];
    const errors = [];

    function prune(now = Date.now()) {
        while (requests.length && requests[0].at < now - WINDOW_MS) requests.shift();
        while (errors.length && errors[0].at < now - WINDOW_MS) errors.shift();
        if (requests.length > MAX_SAMPLES) requests.splice(0, requests.length - MAX_SAMPLES);
        if (errors.length > MAX_SAMPLES) errors.splice(0, errors.length - MAX_SAMPLES);
    }

    function recordRequest({ method, path, status, durationMs }) {
        const at = Date.now();
        requests.push({ at, method, path: String(path || '').slice(0, 120), status: Number(status) || 0, durationMs: Math.max(0, Math.round(durationMs)) });
        prune(at);
        if (status >= 500) errors.push({ at, kind: 'http', status, path: String(path || '').slice(0, 120) });
    }

    function recordError(error, context = {}) {
        const at = Date.now();
        errors.push({
            at,
            kind: context.kind || 'exception',
            status: Number(context.status) || 500,
            path: String(context.path || '').slice(0, 120),
            code: String(error?.code || '').slice(0, 60),
            message: String(error?.message || error || 'Unknown error').slice(0, 240)
        });
        prune(at);
    }

    function snapshot() {
        const now = Date.now();
        prune(now);
        const recent = requests.filter(item => item.at >= now - 60 * 1000);
        const durations = recent.map(item => item.durationMs).sort((a, b) => a - b);
        const percentile = (value) => durations.length
            ? durations[Math.min(durations.length - 1, Math.floor(durations.length * value))]
            : 0;
        const failed = recent.filter(item => item.status >= 400).length;
        return {
            windowSeconds: 300,
            requestsLastMinute: recent.length,
            requestsWindow: requests.length,
            errorsLastMinute: errors.filter(item => item.at >= now - 60 * 1000).length,
            errorsWindow: errors.length,
            errorRatePercent: recent.length ? Number((failed / recent.length * 100).toFixed(2)) : 0,
            latencyMs: { p50: percentile(0.5), p95: percentile(0.95), max: durations.at(-1) || 0 },
            recentErrors: errors.slice(-10).reverse()
        };
    }

    function middleware(req, res, next) {
        const started = Date.now();
        res.on('finish', () => recordRequest({
            method: req.method,
            path: req.path,
            status: res.statusCode,
            durationMs: Date.now() - started
        }));
        try {
            return next();
        } catch (error) {
            recordError(error, { path: req.path });
            throw error;
        }
    }

    return { middleware, recordRequest, recordError, snapshot };
}
