// Building blocks for the /team pages (think "React components", but plain functions that return HTML text).
//
// HOW TO USE, in any page file under pages/:
//     import { Page, Flash, Card, e } from '../../../component/team-ui.js';
//     export default async function (req, res) {
//         res.send(Page({ title: 'Hello', staff: req.team.staff, active: 'inbox', body: Flash(req) + Card('Hi', '<p>…</p>') }));
//     }
//
// SAFETY RULE: a function that takes plain text (title, label, text) escapes it for you.
// Arguments called `body`, `html`, `children` or `cells` are ready-made HTML: escape any user data inside them with e(...).
import { escapeHtml } from '../lib/html.js';
import { can } from '../lib/permissions.js';
import { STATUS_LABEL, EMAIL_PATTERN, toInt } from '../lib/support-constants.js';
import { pageTitle } from '../lib/ui-config.js';
import { ago, agoText } from '../lib/relative-time.js';

export const e = escapeHtml;
export { STATUS_LABEL, EMAIL_PATTERN, toInt };

// ---------- time ----------
export { ago, agoText };
const iso = value => { const d = new Date(value); return Number.isNaN(d.getTime()) ? '' : d.toISOString(); };
// "5 min" label that pages/js/team-ui.js keeps fresh without reloading.
export const Time = value => `<time class="team-time" datetime="${iso(value)}" data-at="${iso(value)}" title="${e(new Date(value).toUTCString())}">${ago(value)}</time>`;
export const duration = seconds => {
    seconds = Number(seconds) || 0;
    if (seconds < 90) return seconds + ' s';
    if (seconds < 5400) return Math.round(seconds / 60) + ' min';
    return (seconds / 3600).toFixed(1) + ' h';
};

// ---------- messages shown at the top of a page ----------
export const Notice = (message, type = 'success') => message ? `<p class="admin-alert ${type}" role="${type === 'error' ? 'alert' : 'status'}">${e(message)}</p>` : '';
// Shows ?ok=... (green) and ?err=... (red) from the address bar. Use back(res, path, text, 'error') to set them.
export const Flash = req => Notice(req.query.ok, 'success') + Notice(req.query.err, 'error');
export const back = (res, path, message, type) => res.redirect(303, `${path}${path.includes('?') ? '&' : '?'}${type === 'error' ? 'err' : 'ok'}=${encodeURIComponent(message)}`);

// Splits the part of the address after the page name, e.g. ['kb', '5', 'delete'] -> { id: 5, words: ['kb', 'delete'] }
export const parseRest = rest => ({ id: toInt(rest.find(part => /^\d+$/.test(part))), words: rest.filter(part => !/^\d+$/.test(part)) });

// ---------- small pieces ----------
export const Chip = (text, extraClass = '') => `<span class="team-chip ${extraClass}">${e(text)}</span>`;
export const StatusChip = (status, id = '') => `<span class="team-chip s-${e(status)}"${id ? ` id="${id}"` : ''}>${e(STATUS_LABEL[status] || status)}</span>`;
export const Stat = (label, value, hint = '') => `<article class="team-stat"><span>${e(label)}</span><strong>${e(String(value))}</strong><small>${e(hint)}</small></article>`;
export const Card = (title, html) => `<section class="team-card"><h2>${e(title)}</h2>${html}</section>`;
export const Eyebrow = text => `<p class="admin-eyebrow">${e(text)}</p>`;
export const Bubble = m => `<div class="team-msg from-${e(m.sender_type)}${m.is_internal ? ' internal' : ''}" data-id="${e(m.id)}"><small>${m.is_internal ? 'Internal note · ' : ''}${e(m.sender_name || m.sender_type)} · ${Time(m.created_at)}</small><p>${e(m.body)}</p></div>`;

// A form with one button, for actions like "Delete" or "Approve". `confirm` asks "Are you sure?" first.
export const ActionForm = ({ action, label, confirm = '', variant = 'secondary', disabled = '' }) =>
    `<form class="inline" method="POST" action="${e(action)}"${confirm ? ` data-confirm="${e(confirm)}"` : ''}><button class="admin-button${variant === 'secondary' ? ' secondary' : ''}" type="submit"${disabled}>${e(label)}</button></form>`;

// ---------- the page frame ----------
// Page = <html>, top bar with the menu, and the main area. Pass staff = null for sign-in style pages (no menu).
export function Page({ title, staff = null, active = '', body, head = '', afterMain = '', csrfToken = staff?.csrfToken || '' }) {
    const links = [['/team/support', 'inbox', 'Inbox'], ['/team/support/dashboard', 'dashboard', 'Dashboard'], ['/team/support/bot', 'bot', 'Bot & replies']];
    if (staff && (staff.role === 'admin' || (staff.role === 'support' && staff.approval === 'approved')) && !staff.mustChange && can(staff.role, 'support.group.use')) links.push(['/team/support/room', 'room', 'Team chat']);
    if (staff && can(staff.role, 'support.handoffs.review')) links.push(['/team/support/handoffs', 'handoffs', 'Escalations'], ['/team/support/staff', 'staff', 'Staff']);
    else links.push(['/team/support/handoffs', 'handoffs', 'Escalations']);
    if (staff?.id) links.push(['/team/support/password', 'password', 'Password']);
    const tokenField = csrfToken ? `<input type="hidden" name="_csrf" value="${e(csrfToken)}">` : '';
    const protectPostForms = markup => tokenField ? String(markup || '').replace(/<form\b[^>]*\bmethod=(?:"POST"|'POST'|POST)[^>]*>/gi, form => form + tokenField) : (markup || '');
    const protectedBody = protectPostForms(body);
    const protectedAfterMain = protectPostForms(afterMain);
    const sessionExpiry = Number(staff?.sessionExpiresAt) || 0;
    const sessionWarning = sessionExpiry ? '<p class="team-session-warning" id="teamSessionWarning" role="status" hidden></p>' : '';
    return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow"><title>${e(pageTitle(title, { space: 'support' }))}</title>
<link href="/css/global.css" rel="stylesheet"><link href="/css/admin.css" rel="stylesheet"><link href="/css/admin-polish.css" rel="stylesheet"><link href="/css/team.css" rel="stylesheet"><link href="/css/support-workspace.css" rel="stylesheet"><link href="/css/admin-a11y.css" rel="stylesheet">${head}<script src="/js/team-ui.js" defer></script><link href="/css/support-group.css" rel="stylesheet"><script src="/js/support-group.js" defer></script></head>
<body${sessionExpiry ? ` data-support-session-expires="${sessionExpiry}"` : ''}><a class="team-skip" href="#main">Skip to content</a>${sessionWarning}<header class="admin-topbar"><div class="admin-topbar-inner">
<a class="admin-brand" href="/team/support"><span class="admin-brand-mark" aria-hidden="true">U</span><span>ULLMS <small>Support Team</small></span></a>
${staff ? `<nav class="admin-topnav" aria-label="Support pages">${links.map(([href, id, label]) => `<a href="${href}"${id === active ? ' class="active" aria-current="page"' : ''}>${label}${id === 'room' ? '<span class="sg-nav-count" data-support-group-url="/team/support/room" hidden></span>' : ''}</a>`).join('')}</nav>
<div class="admin-topbar-actions"><span class="team-who">${staff.name === staff.role ? e(staff.role) : e(staff.name) + ' · ' + e(staff.role)}</span>
${can(staff.role, 'admin.dashboard.use') ? '<a class="admin-view-site" href="/team/admin/dashboard">Admin</a>' : ''}
<form action="/team/support/logout" method="POST">${tokenField}<button class="admin-logout-button" type="submit">Log out</button></form></div>` : ''}
</div></header><main id="main" tabindex="-1" class="admin-container team-container">${protectedBody}</main>${protectedAfterMain}</body></html>`;
}
