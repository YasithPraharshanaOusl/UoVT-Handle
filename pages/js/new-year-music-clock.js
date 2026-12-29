// Use the same server-adjusted Colombo midnight as the greeting countdown.
export function selectNewYearTrack(now, countdownAt) {
    const local = new Date(now + 330 * 60_000);
    const fallback = Date.UTC(local.getUTCFullYear() + (local.getUTCMonth() === 0 ? 0 : 1), 0, 1) - 330 * 60_000;
    const remaining = (Number.isFinite(countdownAt) ? countdownAt : fallback) - now;
    return remaining <= 0 ? 'after' : remaining <= 60_000 ? 'countdown' : 'before';
}
