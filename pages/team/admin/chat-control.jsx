// /team/admin/chat-control: the admin pauses, switches off or switches on the student support chat without leaving the admin panel.
//   POST action=pause (minutes) | resume | switch-off | switch-on     (each one ends with a redirect and a plain sentence)
import { escapeHtml } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { PAUSE_CHOICES, parsePauseMinutes, pauseEndsAt, chatState, remainingText } from '../../../lib/support-chat-pause.js';

const HERE = '/team/admin/chat-control';
const DONE = Object.freeze({
    pause: 'Support chat is paused. It will open again by itself.',
    resume: 'Support chat is open again.',
    'switch-off': 'Support chat is switched off.',
    'switch-on': 'Support chat is switched on.'
});

export default async function (req, res) {
    const store = req.app.locals.portalStore;
    if (!await adminMay(req, store, 'admin.supportchat.control')) return res.redirect(302, '/team/admin/login');
    const support = req.app.locals.supportStore;
    if (!support) return res.status(503).send(adminErrorPage({ active: 'chatcontrol', requestId: req.id, message: 'The support chat is not connected on this site.' }));
    try {
        await store.initialize();
        const actor = (await adminUsername(store)) || 'admin';
        if (req.method === 'POST') {
            const action = typeof req.body?.action === 'string' ? req.body.action : '';
            let detail = '';
            if (action === 'pause') {
                const until = pauseEndsAt(parsePauseMinutes(req.body?.minutes));
                if (!until) return res.redirect(303, `${HERE}?error=minutes`);
                await support.saveSettings({ chatPausedUntil: until }, actor);
                detail = `Chat paused for ${remainingText(until)}.`;
            } else if (action === 'resume') {
                await support.saveSettings({ chatPausedUntil: null }, actor);
                detail = 'Chat pause ended by the admin.';
            } else if (action === 'switch-off' || action === 'switch-on') {
                await support.saveSettings({ chatEnabled: action === 'switch-on', chatPausedUntil: null }, actor);
                detail = action === 'switch-on' ? 'Chat switched on.' : 'Chat switched off.';
            } else {
                return res.redirect(303, `${HERE}?error=action`);
            }
            await store.recordSecurityEvent({ eventType: 'support_chat_control', actor, detail });
            return res.redirect(303, `${HERE}?done=${encodeURIComponent(action)}`);
        }
        const settings = await support.getSettings();
        const status = chatState({ switchedOff: settings.chatSwitchedOff, pausedUntil: settings.chatPausedUntil });
        const done = Object.hasOwn(DONE, String(req.query?.done)) ? DONE[req.query.done] : '';
        const error = req.query?.error === 'minutes' ? 'Choose how long the pause should last.' : (req.query?.error === 'action' ? 'That action is not known.' : '');
        const badge = { on: 'is-active', paused: 'is-warning', off: 'is-inactive' }[status.state];
        const word = { on: 'Open', paused: 'Paused', off: 'Switched off' }[status.state];
        const choices = PAUSE_CHOICES.map((choice, index) => `<label class="admin-choice"><input type="radio" name="minutes" value="${choice.minutes}"${index === 1 ? ' checked' : ''}> <span>${escapeHtml(choice.label)}</span></label>`).join('');
        const actions = status.state === 'on'
            ? `<form method="POST" class="admin-chat-actions"><input type="hidden" name="action" value="pause">
                <fieldset class="admin-fieldset"><legend>Pause the chat for</legend><div class="admin-choice-row">${choices}</div></fieldset>
                <button class="admin-button" type="submit">Pause the chat</button></form>
               <form method="POST"><input type="hidden" name="action" value="switch-off"><button class="admin-secondary-button" type="submit">Switch off until I switch it on</button></form>`
            : status.state === 'paused'
                ? `<form method="POST"><input type="hidden" name="action" value="resume"><button class="admin-button" type="submit">Open the chat now</button></form>
                   <form method="POST"><input type="hidden" name="action" value="switch-off"><button class="admin-secondary-button" type="submit">Switch off until I switch it on</button></form>`
                : `<form method="POST"><input type="hidden" name="action" value="switch-on"><button class="admin-button" type="submit">Switch the chat on</button></form>`;
        return res.send(`<!doctype html><html lang="en"><head>${adminHead('Support chat')}</head><body>${adminTopbar('chatcontrol')}
    <main id="admin-main" tabindex="-1" class="admin-container"><h1>Support chat</h1>
    <p class="admin-page-intro">Pause or switch off the student support chat from here. Chats that are already open stay open for the team to answer.</p>
    ${done ? `<div class="admin-alert success" role="status">${escapeHtml(done)}</div>` : ''}${error ? `<div class="admin-alert error" role="alert">${escapeHtml(error)}</div>` : ''}
    <section class="admin-management-card admin-chat-card" aria-labelledby="chat-state"><h2 id="chat-state">Right now <span class="admin-status ${badge}">${word}</span></h2>
    <p>${escapeHtml(status.text)}</p>${actions}</section></main></body></html>`);
    } catch (error) {
        console.error('Admin support chat control failed:', error);
        return res.status(500).send(adminErrorPage({ active: 'chatcontrol', requestId: req.id, message: 'The support chat settings could not be loaded or saved.' }));
    }
}
