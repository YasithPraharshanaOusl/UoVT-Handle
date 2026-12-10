import { adminMay, adminUsername } from '../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../lib/admin-layout.js';
import { can } from '../../lib/permissions.js';

const MAX_MESSAGE_LENGTH = 2000;

function renderMessages(messages) {
    if (!messages.length) return '<li class="workspace-chat-empty" data-chat-empty>No messages yet. Start the conversation with an update or question.</li>';
    return messages.map(message => {
        const role = message.sender_role === 'developer' ? 'developer' : 'admin';
        const date = new Date(message.created_at);
        const timestamp = Number.isNaN(date.getTime()) ? '' : date.toISOString();
        const shownTime = timestamp ? date.toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' }) : '';
        return `<li class="workspace-chat-message is-${role}" data-message-id="${Number(message.id)}">
            <span class="workspace-chat-avatar" aria-hidden="true">${role === 'developer' ? 'D' : 'A'}</span>
            <div class="workspace-chat-message-card">
                <div class="workspace-chat-message-meta"><span class="workspace-chat-author"><strong>${escapeHtml(message.sender_name)}</strong><span class="workspace-chat-role">${role === 'developer' ? 'Developer' : 'Admin'}</span></span>${shownTime ? `<time datetime="${timestamp}">${escapeHtml(shownTime)}</time>` : ''}</div>
                <p>${escapeHtml(message.body)}</p>
            </div>
        </li>`;
    }).join('');
}

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

function renderPage({ role, username, messages, notice = '', error = '', action, req, res }) {
    const body = `
        <section class="workspace-chat-intro">
            <div class="workspace-chat-heading">
                <span class="workspace-chat-heading-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-9 8.5 9.6 9.6 0 0 1-4-.8L3 21l1.8-4A8.4 8.4 0 0 1 3 11.5 8.5 8.5 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5Z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/></svg></span>
                <div><p class="workspace-chat-eyebrow">The team room</p><h2 role="heading" aria-level="1">Admin <span aria-hidden="true">×</span> Developer</h2>
                    <p>A shared space for quick updates, questions, and decisions.</p></div>
            </div>
            <div class="workspace-chat-tools">
                <a class="workspace-chat-refresh" href="${action}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2"/></svg><span>Refresh</span></a>
                ${role === 'admin' ? `<button class="workspace-chat-clear-trigger" type="button" aria-haspopup="dialog" aria-controls="workspaceClearDialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg><span>Clear history</span></button>` : ''}
            </div>
        </section>
        ${notice ? `<p class="workspace-chat-notice" role="status">${escapeHtml(notice)}</p>` : ''}
        ${error ? `<p class="workspace-chat-error" role="alert">${escapeHtml(error)}</p>` : ''}
        <section class="workspace-chat-panel" aria-label="Conversation">
            <header class="workspace-chat-panel-header">
                <div class="workspace-chat-participants" aria-hidden="true"><span class="workspace-chat-avatar is-admin">A</span><span class="workspace-chat-avatar is-developer">D</span></div>
                <div class="workspace-chat-panel-title"><strong>Private team chat</strong><span>Only Admin and Developer workspace accounts can view this thread</span></div>
                <span class="workspace-chat-presence"><i aria-hidden="true"></i> Team only</span>
            </header>
            <ol class="workspace-chat-list" id="workspaceChatList" aria-label="Conversation messages" aria-live="polite" aria-relevant="additions text">${renderMessages(messages)}</ol>
            <div class="workspace-chat-thread-footer"><span class="workspace-chat-count" id="workspaceChatCount" aria-label="${messages.length} ${messages.length === 1 ? 'message' : 'messages'}">${messages.length} ${messages.length === 1 ? 'message' : 'messages'}</span><span>Your messages stay inside the team workspace</span></div>
            <form class="workspace-chat-form" method="POST" action="${action}">
                <label class="workspace-chat-form-label" for="workspaceMessage">Message the team</label>
                <div class="workspace-chat-compose">
                    <textarea id="workspaceMessage" name="body" maxlength="${MAX_MESSAGE_LENGTH}" rows="2" placeholder="Type your message here…" required></textarea>
                    <button type="submit" aria-label="Send message"><span>Send</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg></button>
                </div>
                <div class="workspace-chat-form-footer"><small>Press Send when you’re ready · Up to ${MAX_MESSAGE_LENGTH.toLocaleString()} characters</small><span class="workspace-chat-private-note"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg> Private team chat</span></div>
            </form>
        </section>
        ${role === 'admin' ? `<dialog class="workspace-chat-clear-dialog" id="workspaceClearDialog" aria-labelledby="workspaceClearTitle" aria-describedby="workspaceClearDescription">
            <form method="POST" action="${action}">
                <input type="hidden" name="action" value="clear">
                <span class="workspace-chat-dialog-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg></span>
                <h2 id="workspaceClearTitle">Clear the team conversation?</h2>
                <p id="workspaceClearDescription">This permanently deletes every message for both Admin and Developer. This cannot be undone.</p>
                <label for="workspaceClearConfirmation">Type <strong>CLEAR</strong> to confirm</label>
                <input id="workspaceClearConfirmation" name="confirmation" type="text" autocomplete="off" required pattern="CLEAR" aria-describedby="workspaceClearDescription">
                <div class="workspace-chat-dialog-actions">
                    <button class="workspace-chat-clear-cancel" type="button" data-clear-cancel>Keep messages</button>
                    <button class="workspace-chat-clear-submit" type="submit">Delete all messages</button>
                </div>
            </form>
        </dialog>` : ''}`;
    const script = `<script>
        (() => {
            const list = document.getElementById('workspaceChatList');
            const count = document.getElementById('workspaceChatCount');
            const clearDialog = document.getElementById('workspaceClearDialog');
            const clearTrigger = document.querySelector('.workspace-chat-clear-trigger');
            let lastId = Math.max(0, ...[...list.querySelectorAll('[data-message-id]')].map(item => Number(item.dataset.messageId) || 0));
            let messageCount = list.querySelectorAll('[data-message-id]').length;
            let polling = false;
            clearTrigger?.addEventListener('click', () => {
                clearDialog.showModal();
                clearDialog.querySelector('input[name="confirmation"]').focus();
            });
            clearDialog?.querySelector('[data-clear-cancel]')?.addEventListener('click', () => clearDialog.close());
            function appendMessage(message) {
                if (!Number.isSafeInteger(Number(message.id)) || Number(message.id) <= lastId) return;
                list.querySelector('[data-chat-empty]')?.remove();
                const item = document.createElement('li');
                const role = message.sender_role === 'developer' ? 'developer' : 'admin';
                item.className = 'workspace-chat-message is-' + role;
                item.dataset.messageId = String(message.id);
                const avatar = document.createElement('span');
                avatar.className = 'workspace-chat-avatar';
                avatar.setAttribute('aria-hidden', 'true');
                avatar.textContent = role === 'developer' ? 'D' : 'A';
                const card = document.createElement('div');
                card.className = 'workspace-chat-message-card';
                const meta = document.createElement('div');
                meta.className = 'workspace-chat-message-meta';
                const author = document.createElement('span');
                author.className = 'workspace-chat-author';
                const name = document.createElement('strong');
                name.textContent = message.sender_name;
                const roleLabel = document.createElement('span');
                roleLabel.className = 'workspace-chat-role';
                roleLabel.textContent = role === 'developer' ? 'Developer' : 'Admin';
                const time = new Date(message.created_at);
                if (!Number.isNaN(time.getTime())) {
                    const timeLabel = document.createElement('time');
                    timeLabel.dateTime = time.toISOString();
                    timeLabel.textContent = time.toLocaleString();
                    meta.append(timeLabel);
                }
                const text = document.createElement('p');
                text.textContent = message.body;
                author.append(name, roleLabel);
                meta.prepend(author);
                card.append(meta, text);
                item.append(avatar, card);
                list.append(item);
                lastId = Number(message.id);
                messageCount += 1;
                count.textContent = messageCount + (messageCount === 1 ? ' message' : ' messages');
                count.setAttribute('aria-label', messageCount + (messageCount === 1 ? ' message' : ' messages'));
                list.scrollTop = list.scrollHeight;
            }
            async function poll() {
                if (polling || document.hidden) return;
                polling = true;
                try {
                    const response = await fetch(${JSON.stringify(action)} + '?after=' + lastId, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
                    if (response.ok) {
                        const data = await response.json();
                        (data.messages || []).forEach(appendMessage);
                    }
                } catch {
                    // The thread remains usable; a later poll will retry.
                } finally {
                    polling = false;
                    window.setTimeout(poll, 10000);
                }
            }
            list.scrollTop = list.scrollHeight;
            window.setTimeout(poll, 10000);
        })();
    </script>`;

    if (role === 'admin') {
        const title = 'Team conversation';
        return res.send(`<!DOCTYPE html><html lang="en"><head>${adminHead(title)}<link href="/css/workspace-chat.css" rel="stylesheet"></head><body>
            ${adminTopbar('collaboration')}<main id="admin-main" tabindex="-1" class="admin-container admin-settings-container workspace-chat-page">${body}</main>${script}</body></html>`);
    }

    const { layout } = req.app.locals.devUi;
    return res.send(layout({
        title: 'Team conversation',
        subtitle: 'A private shared thread for Admin and Developer workspace users.',
        active: 'collaboration',
        username,
        body,
        head: '<link href="/css/workspace-chat.css" rel="stylesheet">',
        script
    }));
}

export default async function (req, res) {
    const store = req.app.locals.portalStore;
    try {
        let role;
        let username;
        const adminRoute = req.path === '/team/admin/collaboration';
        const developerRoute = req.path === '/team/develop/collaboration';
        if (adminRoute && await adminMay(req, store, 'team.chat.use')) {
            role = 'admin';
            username = (await adminUsername(req.app.locals.portalStore) || 'Admin');
        } else if (developerRoute) {
            username = await req.app.locals.developerAuth.require(req, res, { capability: 'team.chat.use' });
            if (!username) return;
            role = 'developer';
        } else if (adminRoute) {
            return res.redirect(302, '/team/admin/login');
        } else {
            return res.status(404).send('Conversation page not found.');
        }

        const action = role === 'admin' ? '/team/admin/collaboration' : '/team/develop/collaboration';
        if (req.method === 'POST') {
            if (req.body?.action === 'clear') {
                if (!can(role, 'team.chat.clear')) return res.status(403).send('Only an Admin can clear the team conversation.');
                if (req.body?.confirmation !== 'CLEAR') {
                    return res.status(400).send('Confirm the clear-history action by typing CLEAR.');
                }
                if (!await req.app.locals.security.rateLimit(req, res, 'workspace-message-clear', 3, 300)) return;
                const deleted = await store.clearWorkspaceMessages();
                await store.recordSecurityEvent({
                    eventType: 'workspace_messages_cleared',
                    severity: 'warning',
                    actor: username,
                    detail: `Deleted ${deleted} team conversation messages.`
                });
                return res.redirect(303, `${action}?cleared=${deleted}`);
            }
            if (!await req.app.locals.security.rateLimit(req, res, 'workspace-message', 20, 60)) return;
            const message = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
            if (!message || message.length > MAX_MESSAGE_LENGTH) {
                const messages = await store.listWorkspaceMessages({ limit: 100 });
                return renderPage({
                    role, username, messages, action, req, res,
                    error: `Enter a message between 1 and ${MAX_MESSAGE_LENGTH.toLocaleString()} characters.`
                });
            }
            await store.addWorkspaceMessage({ senderRole: role, senderName: username, body: message });
            return res.redirect(303, `${action}?sent=1`);
        }
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');

        if (Object.hasOwn(req.query, 'after')) {
            if (!await req.app.locals.security.rateLimit(req, res, 'workspace-message-poll', 60, 60)) return;
            const after = String(req.query.after);
            if (!/^\d{1,15}$/.test(after)) return res.status(400).json({ error: 'Invalid message cursor.' });
            const messages = await store.listWorkspaceMessages({ after: Number(after), limit: 100 });
            const newest = messages.at(-1)?.id;
            if (newest) await store.markWorkspaceMessagesRead(role, Number(newest));
            return res.json({ messages });
        }

        const messages = await store.listWorkspaceMessages({ limit: 100 });
        const newest = messages.at(-1)?.id;
        if (newest) await store.markWorkspaceMessagesRead(role, Number(newest));
        const clearedCount = /^\d{1,9}$/.test(String(req.query.cleared || '')) ? Number(req.query.cleared) : null;
        return renderPage({
            role, username, messages, action, req, res,
            notice: req.query.sent === '1' ? 'Message sent.' : clearedCount !== null ? `Conversation cleared. ${clearedCount} ${clearedCount === 1 ? 'message was' : 'messages were'} deleted.` : ''
        });
    } catch (error) {
        console.error('Workspace conversation error:', error);
        if (!res.headersSent) res.status(503).send(adminErrorPage({ active: 'collaboration', requestId: req.id, message: 'The team conversation is temporarily unavailable. Please try again later.' }));
    }
}
