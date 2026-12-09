// Deep health check for /healthz?deep=1 (developer session only). It asks each service one tiny question and
// reports how long the answer took. Plain /healthz stays free and never touches a database (see server.js).
// Never returns connection strings, tokens or raw error text: only "ok", "down" or "off" and a short code.
import { getMongoDb } from './mongo.js';
import { supportChatBackend, mongoUrlSet } from './support-chat-config.js';
import { isDatabaseConfigured } from './db-env.js';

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
// staffDefaults (optional, only the developer-only deep check passes it): async () => ({ admin: boolean, developer: boolean }),
// true while that role still signs in with the .env default. The answer carries only the words "own", "default" or
// "unknown" and one warning sentence per role — never a name or a password. The public /status page does not pass it.
async function staffSignInState(staffDefaults, timeoutMs) {
    try {
        const state = await withLimit(Promise.resolve().then(staffDefaults), timeoutMs);
        return { admin: state?.admin ? 'default' : 'own', developer: state?.developer ? 'default' : 'own' };
    } catch {
        return { admin: 'unknown', developer: 'unknown' };
    }
}

export async function deepHealth({ pingPostgres, pingMongo, pingRedisFn, staffDefaults, env = process.env, timeoutMs = HEALTH_STEP_TIMEOUT_MS } = {}) {
    const off = { status: 'off' };
    // MongoDB is only asked when the chat is kept there; a chat in the main database is as healthy as that database.
    const chatInMongo = supportChatBackend(env) === 'mongodb';
    const mongoOn = chatInMongo && mongoUrlSet(env);
    const redisOn = Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);
    const postgresOn = isDatabaseConfigured(env);
    const [postgres, mongo, redis, staff] = await Promise.all([
        postgresOn ? timed(() => pingPostgres(), timeoutMs) : off,
        mongoOn ? timed(async () => (pingMongo ? pingMongo() : (await getMongoDb(env)).command({ ping: 1 })), timeoutMs) : off,
        redisOn ? timed(() => (pingRedisFn ? pingRedisFn() : pingRedis(env)), timeoutMs) : off,
        // Needs the database, so it is skipped when Postgres is not set up (the answer would only be "unknown").
        typeof staffDefaults === 'function' && postgresOn ? staffSignInState(staffDefaults, timeoutMs) : null
    ]);
    // Redis and Mongo are optional features. Only Postgres being down makes the whole answer "down".
    const ok = postgres.status === 'ok' || postgres.status === 'slow';
    const report = {
        ok,
        checkedAt: new Date().toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
        // `chat` is the state of whatever keeps the support chat: MongoDB when it is used, otherwise the main database.
        services: { postgres, mongo, redis, chat: chatInMongo ? mongo : postgres }
    };
    if (staff) {
        // A warning, not a failure: the site works, but a default sign-in is a risk until the person chooses their own.
        report.staff = staff;
        report.warnings = ['admin', 'developer'].filter(role => staff[role] === 'default')
            .map(role => `The ${role} still signs in with the default details from the server settings. Choose your own under "My sign-in".`);
    }
    return report;
}
