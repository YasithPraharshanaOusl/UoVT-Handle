import { isAdminAuthenticated } from '../../lib/admin-auth.js';
import { adminHead, adminTopbar } from '../../lib/admin-layout.js';

const MAX_MESSAGE_LENGTH = 2000;

function renderMessages(messages) {
    if (!messages.length) return '<li class="workspace-chat-empty" data-chat-empty>No messages yet. Start the conversation with an update or question.</li>';
    return messages.map(message => {
        const role = message.sender_role === 'developer' ? 'developer' : 'admin';
        const date = new Date(message.created_at);
        const timestamp = Number.isNaN(date.getTime()) ? '' : date.toISOString();
        const shownTime = timestamp ? date.toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' }) : '';
        return `<li class="workspace-chat-message is-${role}" data-message-id="${Number(message.id)}">
            <div class="workspace-chat-message-meta"><strong>${escapeHtml(message.sender_name)}</strong><span>${role === 'developer' ? 'Developer' : 'Admin'}${shownTime ? ` · <time datetime="${timestamp}">${escapeHtml(shownTime)}</time>` : ''}</span></div>
            <p>${escapeHtml(message.body)}</p>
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
            <div><p class="workspace-chat-eyebrow">Admin ↔ Developer</p><h2>Team conversation</h2>
                <p>Share platform updates, ask questions, and keep operational decisions in one private thread.</p></div>
            <a class="workspace-chat-refresh" href="${action}">Refresh conversation</a>
        </section>
        ${notice ? `<p class="workspace-chat-notice" role="status">${escapeHtml(notice)}</p>` : ''}
        ${error ? `<p class="workspace-chat-error" role="alert">${escapeHtml(error)}</p>` : ''}
        <ol class="workspace-chat-list" id="workspaceChatList" aria-live="polite">${renderMessages(messages)}</ol>
        <form class="workspace-chat-form" method="POST" action="${action}">
            <label for="workspaceMessage">Message</label>
            <textarea id="workspaceMessage" name="body" maxlength="${MAX_MESSAGE_LENGTH}" rows="3" placeholder="Write an update or question…" required></textarea>
            <div class="workspace-chat-form-footer"><small>Up to ${MAX_MESSAGE_LENGTH.toLocaleString()} characters. Only Admin and Developer workspace accounts can view this thread.</small>
                <button type="submit">Send message</button></div>
        </form>`;
    const script = `<script>
        (() => {
            const list = document.getElementById('workspaceChatList');
            let lastId = Math.max(0, ...[...list.querySelectorAll('[data-message-id]')].map(item => Number(item.dataset.messageId) || 0));
            let polling = false;
            function appendMessage(message) {
                if (!Number.isSafeInteger(Number(message.id)) || Number(message.id) <= lastId) return;
                list.querySelector('[data-chat-empty]')?.remove();
                const item = document.createElement('li');
                const role = message.sender_role === 'developer' ? 'developer' : 'admin';
                item.className = 'workspace-chat-message is-' + role;
                item.dataset.messageId = String(message.id);
                const meta = document.createElement('div');
                meta.className = 'workspace-chat-message-meta';
                const name = document.createElement('strong');
                name.textContent = message.sender_name;
                const details = document.createElement('span');
                const time = new Date(message.created_at);
                details.textContent = (role === 'developer' ? 'Developer' : 'Admin') + (Number.isNaN(time.getTime()) ? '' : ' · ' + time.toLocaleString());
                const text = document.createElement('p');
                text.textContent = message.body;
                meta.append(name, details);
                item.append(meta, text);
                list.append(item);
                lastId = Number(message.id);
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
            window.setTimeout(poll, 10000);
        })();
    </script>`;

    if (role === 'admin') {
        const title = 'Team conversation';
        return res.send(`<!DOCTYPE html><html lang="en"><head>${adminHead(title)}<link href="/css/workspace-chat.css" rel="stylesheet"></head><body>
            ${adminTopbar('collaboration')}<main class="admin-container admin-settings-container workspace-chat-page">${body}</main>${script}</body></html>`);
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
        if (adminRoute && await isAdminAuthenticated(req, store)) {
            role = 'admin';
            username = process.env.ADMIN_USERNAME || 'Admin';
        } else if (developerRoute) {
            username = await req.app.locals.developerAuth.require(req, res);
            if (!username) return;
            role = 'developer';
        } else if (adminRoute) {
            return res.redirect(302, '/team/admin/login');
        } else {
            return res.status(404).send('Conversation page not found.');
        }

        const action = role === 'admin' ? '/team/admin/collaboration' : '/team/develop/collaboration';
        if (req.method === 'POST') {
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
        return renderPage({
            role, username, messages, action, req, res,
            notice: req.query.sent === '1' ? 'Message sent.' : ''
        });
    } catch (error) {
        console.error('Workspace conversation error:', error);
        if (!res.headersSent) res.status(503).send('The team conversation is temporarily unavailable. Please try again later.');
    }
}
