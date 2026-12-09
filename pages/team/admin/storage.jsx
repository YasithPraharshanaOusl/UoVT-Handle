// /team/admin/storage  -  "Data & storage"
//
// Keeps the free plans (the database host, MongoDB Atlas when the chat is kept there, Upstash Redis) from filling up:
//   * how full each database is
//   * what is removed automatically, and after how many days (policy: lib/retention.js)
//   * "Run clean-up now"
//   * clear chats: team chat (developer x admin), representative chats, student support chats, support x admin escalations
// Only a signed-in admin can open this page or press any button on it.
import { escapeHtml } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { describeRetention, getRetentionPolicy, runMaintenance } from '../../../lib/retention.js';
import { supportChatBackend } from '../../../lib/support-chat-config.js';

const CONFIRM_WORD = 'CLEAR';

export const formatBytes = bytes => {
    const n = Number(bytes) || 0;
    if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(2) + ' GB';
    if (n >= 1024 ** 2) return (n / 1024 ** 2).toFixed(1) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
};

// Every clear button. `run` receives { store, support } and returns the number of removed items.
export const CLEAR_ACTIONS = {
    'clear-team-chat': {
        label: 'Developer and admin team chat', event: 'workspace_messages_cleared',
        run: async ({ store }) => store.clearWorkspaceMessages()
    },
    'clear-representative-chat': {
        label: 'Every admin and representative chat', event: 'representative_messages_cleared',
        run: async ({ store }) => store.clearRepresentativeMessages()
    },
    'clear-support-finished': {
        label: 'Closed student support chats', event: 'support_chats_cleared',
        run: async ({ support }) => { const r = await support.clearChats('finished'); return r.conversations + r.messages; }
    },
    'clear-support-all': {
        label: 'All student support chats, including open ones', event: 'support_chats_cleared',
        run: async ({ support }) => { const r = await support.clearChats('all'); return r.conversations + r.messages; }
    },
    'clear-handoffs-finished': {
        label: 'Answered support and admin escalations', event: 'support_handoffs_cleared',
        run: async ({ support }) => (await support.clearChats('handoffs')).handoffs
    },
    'clear-handoffs-all': {
        label: 'All support and admin escalations, including open ones', event: 'support_handoffs_cleared',
        run: async ({ support }) => (await support.clearChats('all-handoffs')).handoffs
    }
};

function gauge({ title, hint, report, error, notConfigured }) {
    if (notConfigured) return `<article class="st-card"><h3>${title}</h3><p class="st-muted">Not connected.</p><p class="st-hint">${hint}</p></article>`;
    if (error || !report) return `<article class="st-card"><h3>${title}</h3><p class="st-bad">Could not read the size right now.</p><p class="st-hint">${escapeHtml(error || '')}</p></article>`;
    // A chat kept in the main database has no limit of its own: it shares the space of that database.
    if (report.limitBytes == null) return `<article class="st-card"><h3>${title}</h3><p class="st-figure">${formatBytes(report.usedBytes)} <small>of the main database</small></p><p class="st-hint">${hint}</p></article>`;
    const percent = Math.min(100, Math.round(report.usedBytes / report.limitBytes * 1000) / 10);
    const level = percent >= 85 ? 'is-high' : percent >= 65 ? 'is-medium' : 'is-low';
    return `<article class="st-card"><h3>${title}</h3>
        <p class="st-figure">${formatBytes(report.usedBytes)} <small>of ${formatBytes(report.limitBytes)} free</small></p>
        <div class="st-bar ${level}" role="img" aria-label="${percent}% used"><span style="width:${percent}%"></span></div>
        <p class="st-hint">${percent}% used. ${percent >= 85 ? 'Almost full: run the clean-up or shorten a retention limit.' : hint}</p></article>`;
}

function clearForm(action, options = {}) {
    const info = CLEAR_ACTIONS[action];
    return `<form class="st-clear" method="POST" action="/team/admin/storage">
        <input type="hidden" name="action" value="${action}">
        <span class="st-clear-label">${escapeHtml(info.label)}</span>
        <label class="sr-only" for="confirm-${action}">Type ${CONFIRM_WORD} to confirm</label>
        <input id="confirm-${action}" name="confirmation" autocomplete="off" placeholder="Type ${CONFIRM_WORD}" required pattern="${CONFIRM_WORD}">
        <button type="submit" class="st-danger">${options.button || 'Delete'}</button>
    </form>`;
}

export default async function storagePage(req, res) {
    try {
        const store = req.app.locals.portalStore;
        const support = req.app.locals.supportStore || null;
        if (!await adminMay(req, store, 'admin.storage.view')) return res.redirect(302, '/team/admin/login');
        const admin = (await adminUsername(req.app.locals.portalStore) || 'admin');

        if (req.method === 'POST') {
            if (!await req.app.locals.security.rateLimit(req, res, 'admin-storage-action', 20, 300)) return;
            const action = String(req.body?.action || '');
            if (action === 'run-maintenance') {
                const report = await runMaintenance({ store, support, trigger: admin });
                return res.redirect(303, `/team/admin/storage?ran=${report.deleted}${report.errors.length ? '&problem=1' : ''}`);
            }
            const info = CLEAR_ACTIONS[action];
            if (!info) return res.status(400).send('Unknown action.');
            if (req.body?.confirmation !== CONFIRM_WORD) return res.status(400).send(`Confirm by typing ${CONFIRM_WORD}.`);
            if (action.includes('support') || action.includes('handoffs')) {
                if (!support) return res.status(503).send('The support chat database is not connected.');
            }
            const removed = await info.run({ store, support });
            await store.recordSecurityEvent({ eventType: info.event, severity: 'warning', actor: admin, detail: `${info.label}: removed ${removed}.` });
            return res.redirect(303, `/team/admin/storage?cleared=${Number(removed) || 0}&what=${encodeURIComponent(action)}`);
        }

        await store.initialize();
        const settle = async work => { try { return { value: await work() }; } catch (error) { return { error: error.code === 'MONGODB_NOT_CONFIGURED' ? 'not-configured' : (error.code || error.message) }; } };
        const chatInDatabase = (support?.kind || supportChatBackend(process.env)) === 'database';
        const mongoConfigured = chatInDatabase || Boolean(process.env.MONGODB_CONNECTION_STRING || process.env.MONGODB_URI);
        const redisConfigured = Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
        const [db, mongo, backup, events] = await Promise.all([
            settle(() => store.getStorageReport()),
            mongoConfigured && support ? settle(() => support.getStorageReport()) : { error: 'not-configured' },
            redisConfigured ? settle(() => store.redisCommand('STRLEN', 'ullms:scheduled-backup:last')) : { error: 'not-configured' },
            settle(() => store.getSecurityEvents(100))
        ]);
        const lastRun = (events.value || []).find(event => event.event_type === 'maintenance_completed');
        const policy = getRetentionPolicy();

        const flash = req.query?.ran !== undefined
            ? `<p class="st-flash${req.query.problem ? ' is-warning' : ''}" role="status">Clean-up finished: ${Number(req.query.ran) || 0} old rows removed.${req.query.problem ? ' Part of it failed; see the security log for details.' : ''}</p>`
            : req.query?.cleared !== undefined && CLEAR_ACTIONS[String(req.query.what)]
                ? `<p class="st-flash" role="status">${escapeHtml(CLEAR_ACTIONS[String(req.query.what)].label)}: ${Number(req.query.cleared) || 0} removed.</p>`
                : '';

        const tableRows = (db.value?.tables || []).map(table => `<tr><td>${escapeHtml(table.name)}</td><td>about ${table.rows.toLocaleString('en-US')}</td><td>${formatBytes(table.bytes)}</td></tr>`).join('');
        const retentionRows = describeRetention(policy).map(rule => `<tr><td>${escapeHtml(rule.label)}</td><td>${rule.days} days</td></tr>`).join('');
        const backupBytes = Number(backup.value) || 0;

        return res.send(`<!DOCTYPE html><html lang="en"><head>${adminHead('Data & storage')}<link href="/css/admin-storage.css" rel="stylesheet"></head><body>${adminTopbar('storage')}
            <main id="admin-main" tabindex="-1" class="admin-container st-page">
                <h1>Data &amp; storage</h1>
                <p class="admin-page-intro">Chat text, audit rows and counters grow every day. This page shows how full the free plans are, what is removed automatically, and lets you clear chats yourself.</p>
                ${flash}

                <section class="st-section" aria-labelledby="st-usage"><h2 id="st-usage">Free plan usage</h2>
                    <div class="st-grid">
                        ${gauge({ title: 'Main database', hint: 'Students, resources, sessions and team chat.', report: db.value, error: db.error })}
                        ${gauge({ title: chatInDatabase ? 'Support chat (in the main database)' : 'MongoDB (support chat)', hint: chatInDatabase ? 'Student support chats and bot answers. Already counted in the main database above.' : 'Student support chats and bot answers.', report: mongo.value, error: mongo.error === 'not-configured' ? '' : mongo.error, notConfigured: mongo.error === 'not-configured' })}
                        <article class="st-card"><h3>Redis (nightly backup copy)</h3>
                            ${redisConfigured ? `<p class="st-figure">${backupBytes ? formatBytes(backupBytes) : 'No backup yet'}</p><p class="st-hint">Upstash accepts up to 1 MB per request. A larger backup is skipped, and the security log says so.</p>` : '<p class="st-muted">Not connected.</p><p class="st-hint">Redis is optional. Without it the app uses the database only.</p>'}
                        </article>
                    </div>
                </section>

                <section class="st-section" aria-labelledby="st-auto"><h2 id="st-auto">Automatic clean-up</h2>
                    <p class="st-muted">Runs every night (Vercel Cron). MongoDB also deletes old chat messages by itself. ${lastRun ? `Last run: ${escapeHtml(new Date(lastRun.created_at).toLocaleString('en-GB'))}. ${escapeHtml(lastRun.detail || '')}` : 'No clean-up has been recorded yet.'}</p>
                    <form method="POST" action="/team/admin/storage"><input type="hidden" name="action" value="run-maintenance"><button class="st-primary" type="submit">Run clean-up now</button></form>
                    <div class="st-table-wrap"><table class="st-table"><caption class="admin-sr-only">How long each kind of data is kept</caption><thead><tr><th scope="col">Kept for</th><th scope="col">Limit</th></tr></thead><tbody>${retentionRows}</tbody></table></div>
                    <p class="st-hint">Change a limit with an environment variable such as <code>RETENTION_SUPPORT_CLOSED_DAYS=14</code> (see README).</p>
                </section>

                <section class="st-section" aria-labelledby="st-clear"><h2 id="st-clear">Clear chats now</h2>
                    <p class="st-muted">Only admins can do this. Deleted messages cannot be brought back. Type ${CONFIRM_WORD} next to the chat you want to clear.</p>
                    <div class="st-clear-list">
                        ${clearForm('clear-team-chat')}${clearForm('clear-representative-chat')}${clearForm('clear-support-finished')}${clearForm('clear-support-all')}${clearForm('clear-handoffs-finished')}${clearForm('clear-handoffs-all')}
                    </div>
                    <p class="st-hint">To clear one representative only, open Representatives, then Messages.</p>
                </section>

                <section class="st-section" aria-labelledby="st-tables"><h2 id="st-tables">Biggest database tables</h2>
                    ${tableRows ? `<div class="st-table-wrap"><table class="st-table"><caption class="admin-sr-only">Database tables, their rows and size</caption><thead><tr><th scope="col">Table</th><th scope="col">Rows</th><th scope="col">Size</th></tr></thead><tbody>${tableRows}</tbody></table></div>` : '<p class="st-muted">Table sizes are not available right now.</p>'}
                </section>
            </main></body></html>`);
    } catch (error) {
        console.error('Admin storage page failed:', error);
        if (!res.headersSent) return res.status(503).send(adminErrorPage({ active: 'storage', requestId: req.id, message: 'Data and storage is temporarily unavailable.' }));
    }
}
