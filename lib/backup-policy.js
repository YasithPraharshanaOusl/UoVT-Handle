export const SCHEDULED_BACKUP_TABLES = [
    'portal_users',
    'portal_resources',
    'portal_system_settings',
    'portal_security_events'
];

export function shouldStoreScheduledBackup(env = process.env) {
    return Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);
}

// Upstash Redis (free plan) accepts at most 1 MB per request; stay a little under it.
export const MAX_BACKUP_BYTES = 900 * 1024;
