import { randomUUID } from 'node:crypto';
import { escapeHtml as e } from './html.js';
import { supportGroupActor, supportGroupStore } from './support-group-store.js';

const roles = { admin: 'Admin', manager: 'Manager', support: 'Support' };
const cursor = value => /^\d{1,15}$/.test(String(value ?? '')) && Number.isSafeInteger(Number(value)) ? Number(value) : 0;
const countLabel = value => value > 99 ? '99+' : String(value);

function renderMessage(message) {
    const role = roles[message.senderRole] || 'Team';
    const date = new Date(message.createdAt);
    const timestamp = Number.isNaN(date.getTime()) ? '' : date.toISOString();
    const time = timestamp ? date.toLocaleString('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }) : '';
    return `<li class="sg-message${message.mine ? ' is-mine' : ''}" data-message-id="${Number(message.id)}">
        <span class="sg-avatar" aria-hidden="true" data-role="${e(message.senderRole)}">${e(role[0])}</span>
        <article class="sg-message-card"><header><strong>${e(message.senderName)}${message.mine ? ' · You' : ''}</strong><span class="sg-role" data-role="${e(message.senderRole)}">${e(role)}</span>${time ? `<time datetime="${e(timestamp)}">${e(time)}</time>` : ''}</header><p dir="auto">${e(message.body)}</p></article>
    </li>`;
}

export function renderSupportGroup({ action, actor, messages, unread, hasMore, before, notice = '', error = '', draft = '', sendKey = randomUUID() }) {
    const latest = messages.at(-1)?.id || 0;
    const first = messages[0]?.id || 0;
    return `<section class="sg-workspace" data-support-group-room data-room-url="${e(action)}" data-history="${before ? 'true' : 'false'}" data-last-id="${latest}">
        <header class="sg-heading"><div><h1>Support team chat</h1><p>One private conversation for Admin, Manager and Support. Messages are not sent to students.</p></div>${before ? `<a class="sg-button secondary" href="${action}">Return to latest</a>` : `<a class="sg-button secondary" href="${action}">Refresh</a>`}</header>
        <div class="sg-room">
            <header class="sg-room-head"><div class="sg-participants" aria-label="Participants"><span class="sg-avatar" data-role="admin" aria-hidden="true">A</span><span class="sg-avatar" data-role="manager" aria-hidden="true">M</span><span class="sg-avatar" data-role="support" aria-hidden="true">S</span></div><div class="sg-room-title"><strong>Support operations</strong><span>Admin · Manager · Support</span></div><span class="sg-private">Private group</span><span class="sg-unread" data-room-unread ${unread ? '' : 'hidden'}>${countLabel(unread)} unread</span></header>
            ${notice ? `<p class="sg-notice" role="status">${e(notice)}</p>` : ''}${error ? `<p class="sg-error" role="alert">${e(error)}</p>` : ''}
            <div class="sg-thread-scroll" data-room-scroll tabindex="0" aria-label="Support messages">
                <div class="sg-history-link">${hasMore && first ? `<a href="${action}?before=${first}">Load older messages</a>` : '<span>Beginning of available conversation</span>'}</div>
                <ol class="sg-thread" data-room-messages aria-live="polite" aria-relevant="additions">${messages.map(renderMessage).join('') || '<li class="sg-empty" data-room-empty>No messages yet. Send a team update to start the conversation.</li>'}</ol>
            </div>
            <button class="sg-new-messages" type="button" data-room-jump hidden>Jump to latest messages</button>
            <div class="sg-thread-footer"><span data-room-status role="status">${before ? 'Viewing earlier messages' : 'Private team conversation'}</span>${!before && latest ? `<form method="POST" action="${action}" data-room-mark><input type="hidden" name="action" value="read"><input type="hidden" name="through" value="${latest}"><button type="submit" class="sg-text-button">Mark as read</button></form>` : ''}</div>
            ${before ? '<p class="sg-history-note">Return to the latest messages to reply.</p>' : `<form method="POST" action="${action}" class="sg-compose" data-room-compose><input type="hidden" name="action" value="send"><input type="hidden" name="clientKey" value="${e(sendKey)}"><label for="sg-message">Message the team <small>Sending as ${e(roles[actor.role])}</small></label><div class="sg-compose-row"><textarea id="sg-message" name="body" required maxlength="2000" rows="3" dir="auto" placeholder="Write an internal update or question…">${e(draft)}</textarea><button class="sg-button primary" type="submit">Send message <span aria-hidden="true">→</span></button></div><div class="sg-compose-footer"><span data-room-compose-status role="status"></span><span data-room-length>0 / 2000</span></div></form>`}
        </div>
    </section>`;
}

export async function handleSupportGroup(req, res, { user, store, action, render, roomStore = supportGroupStore(store) }) {
    res.set('Cache-Control', 'no-store');
    const actor = supportGroupActor(user);
    if (!actor) return res.status(403).send('Support group access is required.');
    const json = String(req.headers?.accept || '').includes('application/json');
    const mode = typeof req.query?.mode === 'string' ? req.query.mode : '';
    if (!['GET', 'HEAD', 'POST'].includes(req.method)) return res.status(405).send('Method not allowed.');
    try {
        if (req.method !== 'POST') {
            if (mode === 'count') return res.json({ unread: await roomStore.countUnread(actor) });
            if (mode === 'updates') {
                const after = cursor(req.query?.after);
                const [page, unread] = await Promise.all([roomStore.list(actor, { after }), roomStore.countUnread(actor)]);
                return res.json({ ...page, unread });
            }
            if (mode) return res.status(400).json({ error: 'Invalid group request.' });
        }
        let error = '', draft = '', sendKey;
        if (req.method === 'POST') {
            if (req.body?.action === 'read') {
                await roomStore.markRead(actor, cursor(req.body.through));
                return json ? res.json({ unread: await roomStore.countUnread(actor) }) : res.redirect(303, action);
            }
            if (req.body?.action !== 'send') return res.status(400).send('Invalid group action.');
            try {
                const saved = await roomStore.send(actor, { body: req.body.body, clientKey: req.body.clientKey });
                return json ? res.json({ message: saved, nextKey: randomUUID() }) : res.redirect(303, action + '?sent=1');
            } catch (err) {
                if (!(err instanceof TypeError)) throw err;
                if (json) return res.status(400).json({ error: err.message });
                error = err.message;
                res.status(400);
                draft = typeof req.body.body === 'string' ? req.body.body.slice(0, 2000) : '';
                sendKey = randomUUID();
            }
        }
        const before = req.method === 'POST' ? 0 : cursor(req.query?.before);
        const [page, unread] = await Promise.all([roomStore.list(actor, { before }), roomStore.countUnread(actor)]);
        return res.send(render(renderSupportGroup({ action, actor, ...page, unread, before, error, draft, sendKey, notice: req.query?.sent ? 'Message sent.' : '' })));
    } catch (error) {
        console.error('Support team room unavailable:', error);
        if (json || mode) return res.status(503).json({ error: 'Team chat is temporarily unavailable. Retry in a moment.' });
        return res.status(503).send(render('<section class="sg-workspace"><h1>Support team chat</h1><p role="alert">The group conversation is temporarily unavailable. Your other support tools are unaffected.</p><a href="' + e(action) + '">Try again</a></section>'));
    }
}
