// The old Upstash Redis store: only used to import legacy data once and to find old accounts.
// Moved out of portal-store.js unchanged. Remove this file when the old data is confirmed to be in Postgres (S22).

const DEFAULT_DATABASE = {
    lectureVideo: {},
    pastPaper: {},
    lecturePresenNote: {},
    shortNote: {},
    studentHandbook: {},
    otherDocuments: {}
};

export function isRedisConfigured() {
    return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

export async function redisCommand(...command) {
    const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
    const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!redisUrl || !redisToken) {
        throw new Error('Redis is not configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.');
    }

    const response = await fetch(redisUrl.replace(/\/+$/, ''), {
        method: 'POST',
        headers: {
            Authorization: 'Bearer ' + redisToken,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(command)
    });
    if (!response.ok) throw new Error('Redis request failed with status ' + response.status + '.');
    const result = await response.json();
    if (result.error) throw new Error('Redis command failed: ' + result.error);
    return result.result;
}

export function parseLegacyDatabase(value) {
    if (!value) return DEFAULT_DATABASE;
    let database = value;
    for (let attempt = 0; attempt < 2 && typeof database === 'string'; attempt++) {
        database = JSON.parse(database);
    }
    if (!database || typeof database !== 'object' || Array.isArray(database)) {
        throw new Error('Redis portal_database has an invalid format; refusing to import it.');
    }
    return database;
}

export function isValidResourceLink(link) {
    return link
        && ['yt', 'telegram', 'drive', 'whatsapp', 'default'].includes(link.type)
        && typeof link.label === 'string'
        && typeof link.url === 'string'
        && /^https:\/\//.test(link.url);
}

export function legacyUserKey(username) {
    return `portal_user:${Buffer.from(username).toString('base64url')}`;
}
