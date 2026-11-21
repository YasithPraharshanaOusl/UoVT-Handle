// Audit log: who changed what, and when (links, categories, organisation, announcements, students, Recycle bin, sign-ins).
// The events are kept 90 days. Filters work on the server because the log can be long; "Download CSV" gives the same filtered list.
import { escapeHtml } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { icon } from '../../../lib/admin-ui.js';
import { pageHeader } from '../../../lib/admin-sections.js';
import { listBlock, listRow } from '../../../lib/admin-org-pages.js';
import { AUDIT_EVENTS, AUDIT_TYPES, auditLabel, readAuditFilters } from '../../../lib/admin-audit.js';
import { toCsv } from '../../../api/helpers.js';

const BASE = '/team/admin/audit';
const LIMIT = 300;
const stamp = value => new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';

function typeOptions(selected) {
    const groups = {};
    for (const [value, [label, group]] of Object.entries(AUDIT_EVENTS)) (groups[group] ||= []).push([value, label]);
    return `<option value="">All actions</option>` + Object.entries(groups).map(([group, items]) => `<optgroup label="${escapeHtml(group)}">${items.map(([value, label]) => `<option value="${value}"${value === selected ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('')}</optgroup>`).join('');
}

export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.settings.manage')) return res.redirect(302, '/team/admin/login');
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
        await store.initialize();
        const filters = readAuditFilters(req.query);
        const events = await store.getSecurityEvents(LIMIT, filters.store);

        if (req.query.format === 'csv') {
            await Promise.resolve(store.recordSecurityEvent?.({ eventType: 'audit_exported', actor: await adminUsername(store) || 'admin', detail: 'Audit log downloaded as CSV.' }));
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', 'attachment; filename="audit-log.csv"');
            res.setHeader('Cache-Control', 'no-store');
            return res.send(toCsv(['when', 'who', 'action', 'item', 'details', 'importance'], events.map(item => ({
                when: new Date(item.created_at).toISOString(), who: item.actor || '', action: auditLabel(item.event_type), item: item.subject || '', details: item.detail || '', importance: item.severity
            }))));
        }

        const rows = events.map(item => listRow({
            title: auditLabel(item.event_type),
            sub: [item.actor ? `By ${item.actor}` : '', item.subject ? `Item: ${item.subject}` : '', item.detail || ''].filter(Boolean).join(' · '),
            pills: `${item.severity === 'warning' || item.severity === 'critical' ? `<span class="am-pill ${item.severity === 'critical' ? 'is-bad' : 'is-warn'}">${item.severity === 'critical' ? 'Critical' : 'Careful'}</span>` : ''}<span class="am-pill">${escapeHtml(stamp(item.created_at))}</span>`,
            search: `${auditLabel(item.event_type)} ${item.actor || ''} ${item.subject || ''} ${item.detail || ''}`
        }));
        const query = new URLSearchParams(Object.fromEntries(Object.entries({ who: filters.who, type: filters.type, severity: filters.severity, from: filters.from, to: filters.to }).filter(([, value]) => value)));
        query.set('format', 'csv');
        const active = Boolean(filters.who || filters.type || filters.severity || filters.from || filters.to);
        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Audit log')}
</head>
<body>
    ${adminTopbar('audit')}
    <main id="admin-main" tabindex="-1" class="admin-container">
        ${pageHeader({
            title: 'Audit log',
            intro: 'A record of what admins changed: links, categories, organisation, announcements, students and the Recycle bin. Events are kept for 90 days.',
            actions: `<a class="admin-secondary-button" href="${BASE}?${escapeHtml(query.toString())}">${icon('download', 16)}<span>Download CSV</span></a>`
        })}
        <form class="am-toolbar am-audit-filters" method="GET" action="${BASE}">
            <label class="am-field"><span>Who or what</span><input type="search" name="who" value="${escapeHtml(filters.who)}" maxlength="80" placeholder="Admin name or item"></label>
            <label class="am-field"><span>Action</span><select name="type">${typeOptions(filters.type)}</select></label>
            <label class="am-field"><span>Importance</span><select name="severity"><option value="">All</option><option value="warning"${filters.severity === 'warning' ? ' selected' : ''}>Careful (deletes, blocks)</option><option value="info"${filters.severity === 'info' ? ' selected' : ''}>Normal</option></select></label>
            <label class="am-field"><span>From</span><input type="date" name="from" value="${escapeHtml(filters.from)}"></label>
            <label class="am-field"><span>To</span><input type="date" name="to" value="${escapeHtml(filters.to)}"></label>
            <p class="am-toolbar-end"><button class="admin-button" type="submit">${icon('search', 16)}<span>Show</span></button>${active ? `<a class="am-link-button" href="${BASE}">Clear</a>` : ''}</p>
        </form>
        <p class="am-audit-count" role="status">${events.length === LIMIT ? `Showing the latest ${LIMIT} events. Use the filters to narrow it down.` : `${events.length} event${events.length === 1 ? '' : 's'}`}</p>
        ${listBlock({ rows, emptyHtml: active ? 'No events match these filters.' : 'Nothing has been recorded yet. When an admin edits or deletes something it appears here.', pageSize: 50 })}
    </main>
</body>
</html>`);
    } catch (error) {
        console.error('Audit log page failed:', error);
        return res.status(503).send(adminErrorPage({ active: 'audit', requestId: req.id, message: 'The Audit log is not available right now. Please try again in a moment.' }));
    }
}
