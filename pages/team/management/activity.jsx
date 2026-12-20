import { escapeHtml as e } from '../../../lib/html.js';
import { managementHead, managementTopbar, managementEnd, managementPage } from '../../../lib/management-layout.js';
import { managementCan } from '../../../lib/management-auth.js';

const stamp = value => new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Colombo' });
export default async function (req, res) {
    const { manager, store } = req.management;
    if (!managementCan(manager, 'management.activity.view')) return res.redirect(302, '/team/management/login');
    const events = await store.getSecurityEvents(250).catch(() => []);
    const relevant = events.filter(item => {
        const type = String(item.event_type || '');
        return manager.isAdmin || String(item.actor || '').toLowerCase() === manager.username.toLowerCase()
            || /^(manager_|staff_|representative_)/.test(type);
    }).slice(0, 100);
    const rows = relevant.map(item => `<article class="mw-activity-row"><span class="mw-activity-mark ${item.severity === 'warning' || item.severity === 'critical' ? 'is-warning' : ''}">•</span><div><strong>${e(String(item.event_type || 'activity').replaceAll('_',' '))}</strong><p>${e(item.detail || '')}</p><small>${e(item.actor || 'System')}${item.subject ? ' · ' + e(item.subject) : ''}</small></div><time>${e(stamp(item.created_at))}</time></article>`).join('');
    const body = `<header class="mgmt-page-head"><div><p class="mgmt-eyebrow">OPERATIONS OVERSIGHT</p><h1>Activity log</h1><p>Recent staff and representative operations recorded by the platform.</p></div></header><section class="mw-content-card"><div class="mw-activity-list">${rows || '<p class="mw-empty">No management activity has been recorded yet.</p>'}</div></section>`;
    res.send(`<!doctype html><html lang="en"><head>${managementHead('Activity log')}</head><body>${managementTopbar('activity', manager, req.management.csrfToken)}${managementPage(body)}${managementEnd()}</body></html>`);
}
