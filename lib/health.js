// Deep health check for /healthz?deep=1 (developer session only). It asks each service one tiny question and
// reports how long the answer took. Plain /healthz stays free and never touches a database (see server.js).
// Never returns connection strings, tokens or raw error text: only "ok", "down" or "off" and a short code.
import { isMongoConfigured, getMongoDb } from './mongo.js';

export const HEALTH_STEP_TIMEOUT_MS = 4000;
const SLOW_MS = 1500;

function withLimit(promise, ms) {
    let timer;
    const limit = new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'TIMEOUT' })), ms);
    });
    return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

async function timed(run, timeoutMs) {
    const started = Date.now();
    try {
        await withLimit(run(), timeoutMs);
        const ms = Date.now() - started;
        return { status: ms >= SLOW_MS ? 'slow' : 'ok', ms };
    } catch (error) {
        const code = typeof error?.code === 'string' && /^[A-Z0-9_]{2,40}$/.test(error.code) ? error.code : 'ERROR';
        return { status: 'down', ms: Date.now() - started, code };
    }
}

export async function pingRedis(env = process.env, fetchImpl = fetch) {
    const response = await fetchImpl(String(env.UPSTASH_REDIS_REST_URL).replace(/\/+$/, ''), {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + env.UPSTASH_REDIS_REST_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify(['PING'])
    });
    if (!response.ok) throw Object.assign(new Error('redis status'), { code: 'HTTP_' + response.status });
    const body = await response.json();
    if (body.error || body.result !== 'PONG') throw Object.assign(new Error('redis reply'), { code: 'BAD_REPLY' });
}

// deps: { pingPostgres, pingMongo?, pingRedis?, env, timeoutMs }. The three checks run together, not one after another.
export async function deepHealth({ pingPostgres, pingMongo, pingRedisFn, env = process.env, timeoutMs = HEALTH_STEP_TIMEOUT_MS } = {}) {
    const off = { status: 'off' };
    const mongoOn = isMongoConfigured(env);
    const redisOn = Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);
    const postgresOn = Boolean(env.SUPABASE_DB_CONNECTION_STRING || env.SUPABASE_DB_URL || env.DATABASE_URL);
    const [postgres, mongo, redis] = await Promise.all([
        postgresOn ? timed(() => pingPostgres(), timeoutMs) : off,
        mongoOn ? timed(async () => (pingMongo ? pingMongo() : (await getMongoDb(env)).command({ ping: 1 })), timeoutMs) : off,
        redisOn ? timed(() => (pingRedisFn ? pingRedisFn() : pingRedis(env)), timeoutMs) : off
    ]);
    // Redis and Mongo are optional features. Only Postgres being down makes the whole answer "down".
    const ok = postgres.status === 'ok' || postgres.status === 'slow';
    return {
        ok,
        checkedAt: new Date().toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
        services: { postgres, mongo, redis }
    };
}
