// How long data is kept, and the daily clean-up that enforces it.
//
// Why this exists: every free tier has a size or request ceiling (Supabase ~500 MB, MongoDB Atlas M0 512 MB,
// Upstash Redis 256 MB, Vercel function time). Chat text, audit rows and counters pile up quietly, so each kind of
// data gets an age limit here. Change a limit with an environment variable, for example RETENTION_SUPPORT_CLOSED_DAYS=14.
//
// Where it runs:
//   * daily, from Vercel Cron  -> GET /api/cron/maintenance   (see api/cron.js and vercel.json)
//   * on demand, by an admin   -> Admin > Data & storage > "Run clean-up now"
//   * MongoDB also has TTL indexes (mongodb/support-chat-schema.js), so chat text expires even if the cron never runs.

const clampDays = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), 3650) : fallback;
};

// [policy key, environment variable, default days, what it covers (shown to admins)]
export const RETENTION_RULES = [
    ['workspaceChatDays', 'RETENTION_WORKSPACE_CHAT_DAYS', 30, 'Developer and admin team chat'],
    ['representativeChatDays', 'RETENTION_REPRESENTATIVE_CHAT_DAYS', 60, 'Admin and representative chat'],
    ['rejectedSubmissionDays', 'RETENTION_REJECTED_SUBMISSION_DAYS', 90, 'Rejected representative video links'],
    ['supportClosedDays', 'RETENTION_SUPPORT_CLOSED_DAYS', 30, 'Closed support chats (messages included)'],
    ['supportBotOnlyDays', 'RETENTION_SUPPORT_BOT_DAYS', 3, 'Support chats that never reached a person'],
    ['supportStaleDays', 'RETENTION_SUPPORT_STALE_DAYS', 60, 'Support chats left open without any activity'],
    ['supportHandoffDays', 'RETENTION_SUPPORT_HANDOFF_DAYS', 60, 'Answered or closed support escalations'],
    ['supportMissDays', 'RETENTION_SUPPORT_MISS_DAYS', 60, 'Questions the support bot could not answer'],
    ['supportHardCapDays', 'RETENTION_SUPPORT_HARD_CAP_DAYS', 120, 'Any support message, whatever the chat status (automatic, MongoDB TTL)'],
    ['securityEventDays', 'RETENTION_SECURITY_EVENT_DAYS', 60, 'Security and audit log'],
    ['readNotificationDays', 'RETENTION_READ_NOTIFICATION_DAYS', 30, 'Notifications that were read'],
    ['anyNotificationDays', 'RETENTION_ANY_NOTIFICATION_DAYS', 90, 'Notifications, read or not'],
    ['resourceClickDays', 'RETENTION_RESOURCE_CLICK_DAYS', 365, 'Resource click history (feeds "students helped")']
];

export function getRetentionPolicy(env = process.env) {
    return Object.fromEntries(RETENTION_RULES.map(([key, variable, fallback]) => [key, clampDays(env[variable], fallback)]));
}

export function describeRetention(policy = getRetentionPolicy()) {
    return RETENTION_RULES.map(([key, , , label]) => ({ key, label, days: policy[key] }));
}

// Runs every clean-up. Each side is isolated: if MongoDB is down the Supabase clean-up still happens, and the reverse.
export async function runMaintenance({ store, support = null, policy = getRetentionPolicy(), now = new Date(), trigger = 'manual' } = {}) {
    const report = { startedAt: now.toISOString(), trigger, policy, supabase: null, mongo: null, errors: [] };
    try {
        report.supabase = await store.purgeExpiredData(policy);
    } catch (error) {
        report.errors.push('Supabase clean-up failed: ' + (error.code || error.message));
    }
    if (support) {
        try {
            report.mongo = await support.purgeOld(policy);
        } catch (error) {
            // Not configured is normal on a fresh install; anything else is worth showing.
            if (error.code !== 'MONGODB_NOT_CONFIGURED') report.errors.push('Support chat clean-up failed: ' + (error.code || error.message));
        }
    }
    const total = counts => Object.values(counts || {}).reduce((sum, value) => sum + (Number(value) || 0), 0);
    report.deleted = total(report.supabase) + total(report.mongo);
    report.finishedAt = new Date().toISOString();
    try {
        await store.recordSecurityEvent({
            eventType: 'maintenance_completed',
            severity: report.errors.length ? 'warning' : 'info',
            actor: trigger,
            detail: `Removed ${report.deleted} old rows.${report.errors.length ? ' ' + report.errors.join(' ') : ''}`
        });
    } catch { /* the audit log must never break a clean-up */ }
    return report;
}
