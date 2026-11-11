// Short in-memory memory of "who is this session token?" answers, so a chat poll does not ask Postgres every few seconds.
// Rules: only a found user is remembered (a miss is always asked again); an entry lives at most `ttlMs` (default 45 s);
// the key is the token's hash, never the token; sign-out and "sign out other devices" call forget/clear at once;
// the map is capped so it can never grow without limit. Used only by read-only polling, never to allow a write.
import { createHash } from 'node:crypto';

export function createSessionCache({ ttlMs = 45000, maxEntries = 2000, now = () => Date.now() } = {}) {
    const entries = new Map(); // key -> { username, until }
    const keyOf = (token, type) => `${type}:${createHash('sha256').update(String(token)).digest('hex')}`;
    return {
        get(token, type = 'student') {
            if (!token) return undefined;
            const key = keyOf(token, type);
            const hit = entries.get(key);
            if (!hit) return undefined;
            if (hit.until <= now()) { entries.delete(key); return undefined; }
            return hit.username;
        },
        set(token, type, username) {
            if (!token || !username) return;
            if (entries.size >= maxEntries) {
                for (const [key, hit] of entries) if (hit.until <= now()) entries.delete(key);
                if (entries.size >= maxEntries) entries.delete(entries.keys().next().value);
            }
            entries.set(keyOf(token, type), { username, until: now() + ttlMs });
        },
        forget(token, type = 'student') { if (token) entries.delete(keyOf(token, type)); },
        clear() { entries.clear(); },
        get size() { return entries.size; }
    };
}
