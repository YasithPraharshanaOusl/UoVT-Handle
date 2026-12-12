// /team/admin/system: CTL-03 — the admin pauses the whole system for a time (message, end time, ends by itself).
//   POST action=pause (minutes, message) | resume     (ends with redirect + plain sentence; clears gate cache at once)
import { escapeHtml } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { pageHeader } from '../../../lib/admin-sections.js';
import {
    PAUSE_CHOICES,
    parsePauseMinutes,
    pauseEndsAt,
    remainingText,
    systemPauseState,
    DEFAULT_SYSTEM_PAUSE_MESSAGE
} from '../../../lib/support-chat-pause.js';

const HERE = '/team/admin/system';
const DONE = Object.freeze({
    pause: 'The site is paused for students and guests. It will open again by itself.',
    resume: 'The site is open again.'
});

export default async function (req, res) {
    const store = req.app.locals.portalStore;
    if (!await adminMay(req, store, 'admin.system.control')) return res.redirect(302, '/team/admin/login');
    try {
        await store.initialize();
        const actor = (await adminUsername(store)) || 'admin';
        if (req.method === 'POST') {
            const action = typeof req.body?.action === 'string' ? req.body.action : '';
            if (action === 'pause') {
                const until = pauseEndsAt(parsePauseMinutes(req.body?.minutes));
                if (!until) return res.redirect(303, `${HERE}?error=minutes`);
                const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
                const message = (rawMessage || DEFAULT_SYSTEM_PAUSE_MESSAGE).slice(0, 500);
                await store.updateSystemSettings({ adminPausedUntil: until, adminPauseMessage: message }, actor);
                await store.recordSecurityEvent({
                    eventType: 'admin_system_pause',
                    actor,
                    detail: `Admin paused the system for ${remainingText(until)}.`
                });
                req.app.locals.maintenanceGate?.clearCache?.();
                return res.redirect(303, `${HERE}?done=pause`);
            }
            if (action === 'resume') {
                await store.updateSystemSettings({ adminPausedUntil: null }, actor);
                await store.recordSecurityEvent({
                    eventType: 'admin_system_pause',
                    actor,
                    detail: 'Admin ended the system pause early.'
                });
                req.app.locals.maintenanceGate?.clearCache?.();
                return res.redirect(303, `${HERE}?done=resume`);
            }
            return res.redirect(303, `${HERE}?error=action`);
        }

        const settings = await store.getSystemSettings();
        const status = systemPauseState({
            developerMaintenance: settings.maintenanceMode,
            maintenanceMessage: settings.maintenanceMessage,
            pausedUntil: settings.adminPausedUntil,
            pauseMessage: settings.adminPauseMessage
        });
        const done = Object.hasOwn(DONE, String(req.query?.done)) ? DONE[req.query.done] : '';
        const error = req.query?.error === 'minutes'
            ? 'Choose how long the pause should last.'
            : (req.query?.error === 'action' ? 'That action is not known.' : '');
        const badge = { on: 'is-active', paused: 'is-warning', maintenance: 'is-inactive' }[status.state];
        const word = { on: 'Open', paused: 'Paused', maintenance: 'Developer maintenance' }[status.state];
        const choices = PAUSE_CHOICES.map((choice, index) => `<label class="admin-choice"><input type="radio" name="minutes" value="${choice.minutes}"${index === 1 ? ' checked' : ''}> <span>${escapeHtml(choice.label)}</span></label>`).join('');

        const actions = status.state === 'maintenance'
            ? `<p class="admin-helper-text">Developer maintenance is switched on right now, so only the developer can open the site from the Developer console.</p>`
            : status.state === 'paused'
                ? `<p class="admin-helper-text"><strong>Shown to visitors:</strong> ${escapeHtml(status.message)}</p>
                   <form method="POST"><input type="hidden" name="action" value="resume"><button class="admin-button" type="submit">Open the site now</button></form>`
                : `<form method="POST" class="admin-chat-actions"><input type="hidden" name="action" value="pause">
                    <fieldset class="admin-fieldset"><legend>Pause the system for</legend><div class="admin-choice-row">${choices}</div></fieldset>
                    <label>Message shown to students and guests
                        <textarea name="message" rows="3" maxlength="500">${escapeHtml(status.message)}</textarea>
                    </label>
                    <button class="admin-button" type="submit">Pause the system</button></form>`;

        return res.send(`<!doctype html><html lang="en"><head>${adminHead('System pause')}</head><body>${adminTopbar('system')}
    <main id="admin-main" tabindex="-1" class="admin-container">
    ${pageHeader({ eyebrow: 'System', title: 'System pause', intro: 'Pause the whole portal for students and guests for a set time. Admin, developer sign-in, the status page and scheduled clean-up stay open.' })}
    ${done ? `<div class="admin-alert success" role="status">${escapeHtml(done)}</div>` : ''}${error ? `<div class="admin-alert error" role="alert">${escapeHtml(error)}</div>` : ''}
    <section class="admin-management-card admin-chat-card" aria-labelledby="system-state"><h2 id="system-state">Right now <span class="admin-status ${badge}">${escapeHtml(word)}</span></h2>
    <p>${escapeHtml(status.text)}</p>${actions}</section></main></body></html>`);
    } catch (error) {
        console.error('Admin system pause failed:', error);
        return res.status(500).send(adminErrorPage({ active: 'system', requestId: req.id, message: 'The system pause settings could not be loaded or saved.' }));
    }
}
