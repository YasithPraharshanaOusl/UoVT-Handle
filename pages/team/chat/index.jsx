import { escapeHtml as e } from '../../../lib/html.js';
import { pageTitle } from '../../../lib/ui-config.js';

function messageTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

function roleInitial(role) {
    return String(role || '?').trim().charAt(0).toUpperCase() || '?';
}

function messageActions(message) {
    if (!message.can_edit && !message.can_delete) return '';
    return `<details class="team-chat-message-menu">
        <summary aria-label="Message actions"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg></summary>
        <div>${message.can_edit ? '<button type="button" data-team-chat-edit>Edit</button>' : ''}${message.can_delete ? '<button type="button" data-team-chat-delete>Delete</button>' : ''}</div>
    </details>`;
}

function messageCard(message) {
    const role = message.sender_role;
    const mine = message.mine;
    const time = messageTime(message.created_at);
    const updated = message.updated_at ? '<span class="team-chat-message-edited">edited</span>' : '';
    return `<li class="team-chat-message ${mine ? 'is-mine' : ''} is-${e(message.sender_role_key)}"
        data-team-chat-message data-message-id="${Number(message.id)}"
        data-message-conversation="${e(message.conversation_key)}"
        data-message-body="${e(message.body)}" data-message-updated="${e(message.updated_at || '')}">
        ${mine ? '' : `<span class="team-chat-avatar" aria-hidden="true">${e(roleInitial(role))}</span>`}
        <article class="team-chat-message-card">
            <header><span><strong>${mine ? 'You' : e(message.sender_name)}</strong><small>${e(role)}</small></span>${time ? `<time datetime="${e(new Date(message.created_at).toISOString())}">${e(time)}</time>` : ''}</header>
            <p>${e(message.body)}</p>
            ${updated}
            ${messageActions(message)}
        </article>
    </li>`;
}

export default function teamChat(req, res) {
    const {
        user, chosen, roles, messages, csrf, scope, activeConversation,
        conversationTitle, conversationDescription, conversationHierarchy,
        visibleConversationKeys, conversationSummaries, canClear
    } = req.teamChat;
    const currentRole = user ? chosen[0] : '';
    const currentName = user ? user.name || user.username : '';
    const currentLabel = user ? chosen[1] : '';
    const roleLinks = roles.map(([role, label, panel]) =>
        `<li><a href="${panel}/chat-entry"><span class="team-chat-role-avatar" aria-hidden="true">${e(roleInitial(label))}</span><span><strong>${e(label)}</strong><small>Open Team Chat</small></span></a></li>`
    ).join('');

    const accountMenu = user ? `<details class="team-chat-account-menu">
        <summary aria-label="Switch team account"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg></summary>
        <div><strong>Switch team account</strong><small>Signed in as ${e(currentName)} · ${e(currentLabel)}</small><ul>${roleLinks}</ul></div>
    </details>` : '';

    const conversationNode = (node, depth = 0) => {
        if (!visibleConversationKeys.has(node.key)) return '';
        const summary = conversationSummaries[node.key] || {};
        const latest = summary.latest;
        const preview = latest ? latest.body.replace(/\s+/g, ' ').slice(0, 72) : 'Start the conversation';
        const time = latest ? messageTime(latest.created_at) : '';
        const active = node.key === activeConversation;
        const children = (node.children || []).map(child => conversationNode(child, depth + 1)).join('');
        return `<li class="team-chat-hierarchy-node" data-depth="${depth}">
            <a class="team-chat-conversation ${active ? 'is-active' : ''}" href="/team/chat?conversation=${e(node.key)}"
                ${active ? 'aria-current="page"' : ''} data-team-chat-conversation-key="${e(node.key)}">
                <span class="team-chat-conversation-avatar" aria-hidden="true">${e(roleInitial(node.label))}</span>
                <span class="team-chat-conversation-copy"><strong>${e(node.label)}</strong><small data-team-chat-preview>${e(preview)}</small></span>
                <span class="team-chat-conversation-meta"><time data-team-chat-preview-time>${e(time)}</time><b data-team-chat-conversation-count>${Number(summary.count) || 0}</b></span>
            </a>
            ${children ? `<ul class="team-chat-hierarchy-children">${children}</ul>` : ''}
        </li>`;
    };

    const conversationItems = conversationHierarchy.map(node => conversationNode(node)).join('');

    const chatPane = user ? `<section class="team-chat-pane" aria-label="Team conversation">
        <header class="team-chat-thread-header">
            <a class="team-chat-mobile-back" href="/team" aria-label="Back to team workspaces"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></a>
            <span class="team-chat-thread-avatar" aria-hidden="true">${e(roleInitial(conversationTitle))}</span>
            <div class="team-chat-thread-title"><h1>${e(conversationTitle)}</h1><p><span class="team-chat-live-dot" aria-hidden="true"></span><span data-team-chat-status role="status" aria-live="polite">Live updates on</span></p></div>
            <span class="team-chat-message-count" data-team-chat-count>${messages.length} ${messages.length === 1 ? 'message' : 'messages'}</span>
            ${canClear ? `<button class="team-chat-clear-all" type="button" data-team-chat-clear><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/></svg><span>Clear all</span></button>` : ''}
            ${accountMenu}
        </header>
        <p class="team-chat-thread-description">${e(conversationDescription)}</p>
        <ol class="team-chat-list" aria-label="Latest messages" aria-live="polite" aria-relevant="additions text"
            data-team-chat-messages data-team-chat-current-role="${e(currentRole)}"
            data-team-chat-conversation="${e(activeConversation)}" data-team-chat-scope="${e(scope)}">
        ${messages.length ? messages.map(messageCard).join('') : `<li class="team-chat-empty" data-team-chat-empty><span aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 11.5a8.5 8.5 0 0 1-9 8.5 9.6 9.6 0 0 1-4-.8L3 21l1.8-4A8.4 8.4 0 0 1 3 11.5 8.5 8.5 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5Z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/></svg></span><strong>No messages yet</strong><p>Start the conversation with an update or question.</p></li>`}</ol>
        <form class="team-chat-composer" method="POST" action="/team/chat">
            <input type="hidden" name="_csrf" value="${e(csrf)}">
            <input type="hidden" name="action" value="send">
            <input type="hidden" name="conversation" value="${e(activeConversation)}">
            <label class="sr-only" for="teamMessage">Message the team</label>
            <div class="team-chat-compose-row">
                <textarea id="teamMessage" name="body" maxlength="2000" rows="1" placeholder="Type a message" required></textarea>
                <button type="submit" aria-label="Send message"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg></button>
            </div>
            <div class="team-chat-compose-footer"><small><span data-team-chat-counter>0</span>/2,000 characters</small><span>Private team workspace</span></div>
        </form>
    </section>` : `<section class="team-chat-guest" aria-labelledby="team-chat-guest-title">
        <span aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg></span>
        <div><h1 id="team-chat-guest-title">Choose a team role</h1><p>Sign in with a team account to read and send messages in this private conversation.</p></div>
    </section>`;

    return res.send(`<!doctype html><html lang="en" translate="no"><head>
        <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="robots" content="noindex, nofollow"><title>${e(pageTitle('Team Chat'))}</title>
        <link rel="stylesheet" href="/css/global.css"><link rel="stylesheet" href="/css/team-chat-workspace.css"></head>
        <body class="team-chat-body"><div class="team-chat-shell">
        <aside class="team-chat-sidebar" aria-label="Team conversations">
            <header class="team-chat-sidebar-header">
                <a class="team-chat-brand" href="/team" aria-label="ULLMS team workspaces"><span class="team-chat-brand-mark" aria-hidden="true">U</span><span>ULLMS <small>TEAM CHAT</small></span></a>
                <a class="team-chat-directory-link" href="/team" aria-label="Back to team workspaces"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4z"/><path d="M8 9h8M8 13h5"/></svg></a>
            </header>
            <div class="team-chat-account-card">
                <span class="team-chat-account-avatar" aria-hidden="true">${e(roleInitial(user ? currentLabel : 'Team'))}</span>
                <span><strong>${user ? e(currentName) : 'Team Chat'}</strong><small>${user ? `${e(currentLabel)} · signed in` : 'Choose a team role'}</small></span>
            </div>
            <div class="team-chat-conversation-heading"><h2>Chats</h2><span>${messages.length} ${messages.length === 1 ? 'message' : 'messages'}</span></div>
            <nav class="team-chat-conversations" aria-label="Team conversations"><ul class="team-chat-hierarchy">${conversationItems}</ul></nav>
            <details class="team-chat-sidebar-account"${user ? '' : ' open'}>
                <summary><span>Switch team account</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></summary>
                <ul>${roleLinks}</ul>
            </details>
        </aside>
        <main class="team-chat-main">${chatPane}</main>
        </div>${user ? '<script src="/js/team-chat-workspace.js" defer></script>' : ''}</body></html>`);
}
