// The two nightly jobs (backup 02:00 UTC, maintenance 03:30 UTC, the same times as vercel.json) for a server that is NOT on Vercel.
// Vercel Cron calls /api/cron/*; on your own computer or VPS this timer calls the same functions inside the running process.
// A job runs once per day, in the hour after its time (so a restart in the middle of the day does not repeat it, and a computer that was asleep
// for the whole hour skips that day). SCHEDULER=off turns it off (use a real cron job instead).
import { runScheduledBackup, runScheduledMaintenance } from '../api/cron.js';

export const SCHEDULED_JOBS = [
    { name: 'backup', hour: 2, minute: 0, run: app => runScheduledBackup(app, { actor: 'local-scheduler', path: 'scheduler:backup' }) },
    { name: 'maintenance', hour: 3, minute: 30, run: app => runScheduledMaintenance(app, { trigger: 'local-scheduler', path: 'scheduler:maintenance' }) }
];
const WINDOW_MINUTES = 60;

export function schedulerEnabled(env = process.env) {
    if (env.VERCEL) return false;
    return !/^(off|false|0|no)$/i.test(String(env.SCHEDULER || '').trim());
}

/** Which jobs are due at `now` (a Date) given the day each one last ran. Pure, for tests. */
export function dueJobs(now, lastRunDay = {}, jobs = SCHEDULED_JOBS) {
    const day = now.toISOString().slice(0, 10);
    const minutes = now.getUTCHours() * 60 + now.getUTCMinutes();
    return jobs.filter(job => {
        const start = job.hour * 60 + job.minute;
        return minutes >= start && minutes < start + WINDOW_MINUTES && lastRunDay[job.name] !== day;
    });
}

export function startScheduler(app, { env = process.env, log = console, now = () => new Date(), setTimer = setInterval, jobs = SCHEDULED_JOBS } = {}) {
    if (!schedulerEnabled(env)) return null;
    const lastRunDay = {};
    let busy = false;
    const tick = async () => {
        if (busy) return;
        busy = true;
        try {
            for (const job of dueJobs(now(), lastRunDay, jobs)) {
                lastRunDay[job.name] = now().toISOString().slice(0, 10);
                const result = await job.run(app);
                log.log?.(`Scheduled ${job.name}: ${result.status}`);
            }
        } catch (error) {
            log.error?.('Scheduled job failed:', error.message);
        } finally {
            busy = false;
        }
    };
    const timer = setTimer(tick, 60_000);
    timer.unref?.();
    return { stop: () => clearInterval(timer), tick };
}
