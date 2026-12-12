// Student announcements: write one, read and edit the ones that exist, hide or show them, delete one or many, and choose after how many
// days old announcements are deleted by themselves (up to 180). An announcement can be kept permanently instead.
// The rules live in lib/announcement-admin.js and lib/announcement-store.js; the POST is handled in server.js.
import { escapeHtml } from '../../../lib/html.js';
import { adminMay } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { icon } from '../../../lib/admin-ui.js';
import { pageHeader, flash, drawer, drawerButton } from '../../../lib/admin-sections.js';
import { toolbar, listBlock, listRow } from '../../../lib/admin-org-pages.js';
import { MAX_AUTO_DELETE_DAYS } from '../../../lib/announcement-store.js';
import { periodOptions, periodLabel } from '../../../lib/library-period.js';
import { siteTermLabel, termWord, termTitle } from '../../../lib/term-structure.js';

const BASE = '/team/admin/announcements';
const SEVERITY = {
    info: ['Information', 'is-info'],
    success: ['Good news', 'is-ok'],
    warning: ['Warning', 'is-warn'],
    critical: ['Critical', 'is-bad']
};
const DAY = 24 * 60 * 60 * 1000;

const pill = (text, kind = '') => `<span class="am-pill${kind ? ' ' + kind : ''}">${escapeHtml(text)}</span>`;
const validDate = value => { const date = value ? new Date(value) : null; return date && !Number.isNaN(date.getTime()) ? date : null; };
const day = value => { const date = validDate(value); return date ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : ''; };
const stamp = value => { const date = validDate(value); return date ? date.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC' : ''; };
const inputStamp = value => { const date = validDate(value); return date ? date.toISOString().slice(0, 16) : ''; };
const snippet = text => { const flat = String(text || '').replace(/\s+/g, ' ').trim(); return flat.length > 150 ? flat.slice(0, 147) + '…' : flat; };

function fields(prefix, audienceHtml) {
    return `<label>Title<input name="title" maxlength="160" placeholder="Exam timetable released" required${prefix === 'edit' ? ' data-autofocus' : ''}></label>
        <label>Message<textarea name="message" maxlength="2000" rows="7" placeholder="Share the important details with students." required></textarea></label>
        <div class="am-form-row">
            <label>Importance<select name="severity">${Object.entries(SEVERITY).map(([value, [label]]) => `<option value="${value}">${label}</option>`).join('')}</select></label>
            <label>Show from (optional, UTC)<input type="datetime-local" name="startsAt"><small>Leave empty to show it now.</small></label>
        </div>
        <label>Hide from students on (optional, UTC)<input type="datetime-local" name="expiresAt"></label>
        <fieldset class="am-audience"><legend>Who sees it</legend>${audienceHtml}</fieldset>
        <label class="am-keep"><input type="checkbox" name="keepForever" value="yes"><span>Keep this announcement permanently</span><small>It is never deleted automatically. You can still hide or delete it yourself.</small></label>`;
}

export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.dashboard.use')) return res.redirect(302, '/team/admin/login');
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
        await store.initialize();
        const [announcements, settings, universities, departments, degreeRows] = await Promise.all([
            store.getAdminAnnouncements(), store.getAnnouncementSettings(), store.getUniversities(), store.getDepartments(),
            typeof store.getAllDegreeCourseRows === 'function' ? store.getAllDegreeCourseRows().catch(() => []) : []
        ]);
        // One name when every degree uses it ("Trimester"); otherwise "Period", because the list is not about one degree.
        const termLabel = siteTermLabel(degreeRows), word = termWord(termLabel), Word = termTitle(termLabel);
        const message = typeof req.query.done === 'string' ? req.query.done.slice(0, 300) : '';
        const messageType = req.query.type === 'error' ? 'error' : 'success';
        const days = settings.autoDeleteDays;
        const live = announcements.filter(item => item.active).length;
        const kept = announcements.filter(item => item.keep_forever).length;
        const now = Date.now();
        const uniName = new Map(universities.map(item => [Number(item.id), item.name]));
        const depName = new Map(departments.map(item => [Number(item.id), item.name]));
        const audienceHtml = `<p class="am-hint">Leave all three on "Everyone" to reach every student. Choose more than one to narrow it (for example one department in ${word} 3).</p>
            <label>University<select name="audienceUniversityId"><option value="">Everyone</option>${universities.map(item => `<option value="${escapeHtml(String(item.id))}">${escapeHtml(item.name)}</option>`).join('')}</select></label>
            <label>Department<select name="audienceDepartmentId"><option value="">Everyone</option>${departments.map(item => `<option value="${escapeHtml(String(item.id))}">${escapeHtml(item.name)} (${escapeHtml(item.university || '')})</option>`).join('')}</select></label>
            <label>${Word}<select name="audienceSemester"><option value="">Everyone</option>${periodOptions('', { common: false, termLabel: Word })}</select></label>`;
        const audienceText = item => {
            const parts = [];
            if (item.audience_university_id) parts.push(uniName.get(Number(item.audience_university_id)) || 'a deleted university');
            if (item.audience_department_id) parts.push(depName.get(Number(item.audience_department_id)) || 'a deleted department');
            if (item.audience_semester) parts.push(periodLabel(item.audience_semester, Word));
            return parts.join(' · ');
        };

        const rows = announcements.map(item => {
            const [label, tone] = SEVERITY[item.severity] || SEVERITY.info;
            const goneAt = item.keep_forever ? null : new Date(Math.max(new Date(item.created_at).getTime(), new Date(item.starts_at).getTime()) + days * DAY);
            const left = goneAt ? Math.max(0, Math.ceil((goneAt.getTime() - now) / DAY)) : null;
            const retention = item.keep_forever ? 'Kept permanently' : `Deleted automatically on ${day(goneAt)} (${left === 0 ? 'today' : `in ${left} day${left === 1 ? '' : 's'}`})`;
            const expires = item.expires_at ? ` · Hidden from students on ${stamp(item.expires_at)}` : '';
            const fill = {
                _title: item.title, _subtitle: `Published ${stamp(item.created_at)}${item.created_by ? ' by ' + item.created_by : ''}`,
                id: String(item.id), title: item.title, message: item.message, severity: item.severity,
                startsAt: inputStamp(item.starts_at), audienceUniversityId: item.audience_university_id ? String(item.audience_university_id) : '',
                audienceDepartmentId: item.audience_department_id ? String(item.audience_department_id) : '', audienceSemester: item.audience_semester ? String(item.audience_semester) : '',
                expiresAt: inputStamp(item.expires_at), keepForever: Boolean(item.keep_forever), retention: retention + expires
            };
            const toggle = `<form class="am-inline" method="POST" action="${BASE}"><input type="hidden" name="action" value="toggle"><input type="hidden" name="id" value="${escapeHtml(String(item.id))}"><input type="hidden" name="active" value="${item.active ? 'false' : 'true'}">
                <button class="admin-secondary-button" type="submit" title="${item.active ? 'Hide from students (nothing is deleted)' : 'Show to students again'}">${icon(item.active ? 'eye-off' : 'eye', 15)}<span>${item.active ? 'Hide' : 'Show'}</span></button></form>`;
            const del = `<form class="am-inline" method="POST" action="${BASE}" data-confirm="Delete this announcement permanently? This cannot be undone.">
                <input type="hidden" name="action" value="delete"><input type="hidden" name="id" value="${escapeHtml(String(item.id))}">
                <button class="am-icon-button is-danger" type="submit" title="Delete" aria-label="Delete ${escapeHtml(item.title)}">${icon('trash', 16)}</button></form>`;
            return listRow({
                title: item.title, sub: `${snippet(item.message)}`, search: `${item.title} ${item.message}`, off: !item.active, pick: item.id,
                data: { status: item.active ? 'visible' : 'hidden', audience: audienceText(item) ? 'targeted' : 'everyone', keep: item.keep_forever ? 'permanent' : 'automatic', severity: item.severity },
                pills: `${pill(label, tone)}${!item.active ? pill('Hidden') : new Date(item.starts_at).getTime() > now ? pill('Scheduled ' + day(item.starts_at), 'is-warn') : pill('Visible', 'is-ok')}${audienceText(item) ? pill('For ' + audienceText(item), 'is-info') : ''}${item.keep_forever ? pill('Permanent', 'is-info') : pill('Deleted ' + day(goneAt))}`,
                actions: toggle + del + drawerButton({ id: 'announcement-edit', label: 'Open', fill, iconName: 'edit', title: 'Read, edit or delete' })
            });
        });

        const filters = [
            { key: 'status', label: 'Status', all: 'Visible and hidden', options: '<option value="visible">Visible to students</option><option value="hidden">Hidden</option>' },
            { key: 'keep', label: 'Retention', all: 'Any', options: '<option value="permanent">Permanent</option><option value="automatic">Auto-deleted</option>' },
            { key: 'audience', label: 'Audience', all: 'Any', options: '<option value="everyone">Everyone</option><option value="targeted">Chosen students only</option>' },
            { key: 'severity', label: 'Importance', all: 'Any', options: Object.entries(SEVERITY).map(([value, [label]]) => `<option value="${value}">${label}</option>`).join('') }
        ];

        const settingsCard = `<section class="am-card" aria-labelledby="announcementSettingsHeading">
            <div class="am-card-head"><div><h2 id="announcementSettingsHeading">Automatic clean-up</h2><p>Old announcements are deleted for you, so the list stays short. Ones you keep permanently are never deleted.</p></div></div>
            <form action="${BASE}" method="POST" class="am-form am-form-row am-settings-inline">
                <input type="hidden" name="action" value="save-settings">
                <label>Delete announcements after (days)<input type="number" name="autoDeleteDays" min="1" max="${MAX_AUTO_DELETE_DAYS}" step="1" value="${days}" inputmode="numeric" required><small>From 1 to ${MAX_AUTO_DELETE_DAYS} days after they are published. Now: ${days} day${days === 1 ? '' : 's'}.</small></label>
                <div class="am-form-actions"><button class="admin-secondary-button" type="submit">Save</button></div>
            </form>
        </section>`;

        const addBody = `<form class="am-form" id="announcement-add-form" method="POST" action="${BASE}"><input type="hidden" name="action" value="create">${fields('add', audienceHtml)}</form>`;
        const editBody = `<form class="am-form" id="announcement-edit-form" method="POST" action="${BASE}"><input type="hidden" name="action" value="update"><input type="hidden" name="id" value="">${fields('edit', audienceHtml)}
                <p class="am-hint" data-fill-text="retention"></p></form>
            <div class="am-danger-zone">
                <h3>Delete this announcement</h3>
                <p>Removes it for every student. This cannot be undone. You can hide it instead.</p>
                <form method="POST" action="${BASE}" data-confirm="Delete this announcement permanently?">
                    <input type="hidden" name="action" value="delete"><input type="hidden" name="id" value="">
                    <button class="admin-danger-button" type="submit">${icon('trash', 15)}<span>Delete announcement</span></button>
                </form>
            </div>`;
        const drawers = drawer({
            id: 'announcement-add', title: 'New announcement', subtitle: 'Students see it straight away.', body: addBody,
            footer: '<button type="button" class="admin-secondary-button" data-drawer-close>Cancel</button><button class="admin-button" type="submit" form="announcement-add-form">Publish announcement</button>'
        }) + drawer({
            id: 'announcement-edit', title: 'Announcement', subtitle: 'Read, edit or delete this announcement.', body: editBody, wide: true,
            footer: '<button type="button" class="admin-secondary-button" data-drawer-close>Close</button><button class="admin-button" type="submit" form="announcement-edit-form">Save changes</button>'
        });

        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Announcements')}
</head>
<body>
    ${adminTopbar('announcements')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-announcements-page">
        ${pageHeader({
            title: 'Announcements',
            intro: 'Short notices that appear on every student dashboard until a student dismisses them or you hide them.',
            actions: `<button type="button" class="admin-button" data-drawer-open="announcement-add">${icon('plus', 16)}<span>New announcement</span></button>`
        })}
        ${flash(message, messageType)}
        ${settingsCard}
        <section aria-labelledby="liveAnnouncementsHeading">
            <div class="am-card-head"><div><h2 id="liveAnnouncementsHeading">All announcements</h2><p>${live} visible now · ${announcements.length} in total · ${kept} kept permanently</p></div></div>
            ${toolbar({ placeholder: 'Search title or message', filters, noun: 'announcements' })}
            ${listBlock({ rows, emptyHtml: 'No announcements yet. Use <b>New announcement</b> to write the first one.', pageSize: 20, pick: { kind: 'announcement', base: BASE, noun: 'announcements' } })}
        </section>
    </main>
    ${drawers}
</body>
</html>`);
    } catch (error) {
        console.error('Admin announcements page error:', error);
        if (!res.headersSent) return res.status(500).send(adminErrorPage({ active: 'announcements', requestId: req.id, message: 'Announcements are unavailable. Please try again later.' }));
    }
}
