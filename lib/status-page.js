// The public /status page (IMP-11). It shows students and staff, in plain words, whether the site, the account data and
// the support chat are working. It never shows service names, times, error codes or settings text: only a state word.
// One check is shared by every visitor for STATUS_CACHE_MS (and a check that is already running is joined, not repeated),
// so a busy status page cannot cost the databases more than one tiny question per half minute per server instance.
export const STATUS_CACHE_MS = 30000;

const WORDS = { ok: 'Working', slow: 'Slow', down: 'Not working', off: 'Not available' };
const MARKS = { ok: '\u2713', slow: '!', down: '\u2715', off: '\u2013' };
const OVERALL = {
    ok: 'Everything is working.',
    degraded: 'Some features are slow or limited right now.',
    down: 'Some things are not working right now. We are looking at it.',
    maintenance: 'The site is in maintenance. It will be back soon.'
};

function stateOf(entry, offState) {
    const status = entry && typeof entry.status === 'string' ? entry.status : 'down';
    if (status === 'off') return offState;
    return status === 'ok' || status === 'slow' ? status : 'down';
}

// result: { report, maintenance } as returned by the check. A missing or broken report counts as "not working".
export function summarizeStatus(result) {
    const services = result?.report?.services || {};
    const rows = [
        { id: 'site', label: 'Website', detail: 'Pages and sign-in screens', state: 'ok' },
        // Account data cannot be "not set up" for a student: if it is missing, it is not working.
        { id: 'data', label: 'Accounts and learning resources', detail: 'Sign-in, your library and your settings', state: stateOf(services.postgres, 'down') },
        { id: 'chat', label: 'Support chat', detail: 'Messages with the support team', state: stateOf(services.chat ?? services.mongo, 'off') }
    ];
    let overall = 'ok';
    if (result?.maintenance) overall = 'maintenance';
    else if (rows[1].state === 'down') overall = 'down';
    else if (rows.some((row) => row.state === 'slow' || row.state === 'down')) overall = 'degraded';
    const checkedAt = Number.isFinite(Date.parse(result?.report?.checkedAt)) ? new Date(result.report.checkedAt).toISOString() : '';
    return { overall, message: OVERALL[overall], rows: rows.map((row) => ({ ...row, word: WORDS[row.state], mark: MARKS[row.state] })), checkedAt };
}

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function renderStatusBody(summary) {
    const rows = summary.rows.map((row) => `
            <li class="status-row is-${row.state}">
                <span class="status-mark" aria-hidden="true">${row.mark}</span>
                <span class="status-text"><strong>${escapeHtml(row.label)}</strong><small>${escapeHtml(row.detail)}</small></span>
                <span class="status-word">${escapeHtml(row.word)}</span>
            </li>`).join('');
    const checked = summary.checkedAt ? `Checked at ${escapeHtml(summary.checkedAt.slice(11, 16))} UTC. ` : '';
    return `<section class="status-banner is-${escapeHtml(summary.overall)}" role="status">
            <h2>${escapeHtml(summary.message)}</h2>
        </section>
        <ul class="status-list" aria-label="Status of each part">${rows}
        </ul>
        <p class="status-note">${checked}This page checks again about every 30 seconds. If something is not working, tell us from the Contact page.</p>`;
}

// run(): async () => ({ report, maintenance }). Never throws: a failed check is reported as "not working".
export function createStatusChecker({ run, ttlMs = STATUS_CACHE_MS, now = Date.now } = {}) {
    let cached = null;
    let cachedAt = 0;
    let running = null;
    return async function check() {
        if (cached && now() - cachedAt < ttlMs) return cached;
        if (running) return running;
        running = (async () => {
            let result;
            try { result = await run(); } catch { result = { report: null, maintenance: false }; }
            cached = summarizeStatus(result);
            cachedAt = now();
            return cached;
        })().finally(() => { running = null; });
        return running;
    };
}
