import { escapeHtml as e } from '../../../lib/html.js';
import { pageTitle } from '../../../lib/ui-config.js';
import { messageParts } from '../../js/team-chat-links.js';

const icons = {
    message:'<path d="M21 11.5a8.5 8.5 0 0 1-9 8.5 9.6 9.6 0 0 1-4-.8L3 21l1.8-4A8.4 8.4 0 0 1 3 11.5 8.5 8.5 0 0 1 21 11.5Z"/>',
    lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    back:'<path d="m15 18-6-6 6-6"/>',
    send:'<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'
};
const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[name]+'</svg>';
const time = value => {
    const date=new Date(value);
    return Number.isNaN(date.getTime()) || !value ? '' : date.toLocaleString('en-GB',{timeZone:'Asia/Colombo',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
};
const initial = value => String(value || '?').trim().slice(0,1).toUpperCase();
const text = value => messageParts(value).map(part=>part.href ? '<a href="'+e(part.href)+'" target="_blank" rel="noopener noreferrer">'+e(part.text)+'</a>' : e(part.text)).join('');
function messageCard(message) {
    const date=time(message.created_at);
    return `<li class="team-chat-message${message.mine?' is-mine':''}" data-team-chat-message data-message-id="${Number(message.id)}" data-message-conversation="${e(message.conversation_key)}" data-message-body="${e(message.body)}">
        <span class="tc-avatar" aria-hidden="true">${e(initial(message.sender_name))}</span>
        <div class="tc-message-content"><header><strong>${message.mine?'You':e(message.sender_name)}</strong><span class="tc-role">${e(message.sender_role)}</span><time>${e(date)}</time>${message.updated_at?'<span class="tc-edited">Edited</span>':''}</header>
            <article class="team-chat-message-card"><p dir="auto">${text(message.body)}</p>
                ${message.can_edit||message.can_delete?`<details class="team-chat-message-menu"><summary aria-label="Message actions">${icon('more')}</summary><div>${message.can_edit?'<button type="button" data-team-chat-edit>Edit message</button>':''}${message.can_delete?'<button type="button" data-team-chat-delete>Delete message</button>':''}</div></details>`:''}</article></div>
    </li>`;
}
function conversation(item, summary, endpoint, active) {
    return `<li><a class="team-chat-conversation${active?' is-active':''}" data-team-chat-conversation-key="${e(item.key)}" data-conversation-kind="${e(item.kind)}" href="${e(endpoint)}?conversation=${encodeURIComponent(item.key)}"${active?' aria-current="page"':''}>
        <span class="tc-conversation-icon" aria-hidden="true">${item.kind==='direct'?icon('lock'):icon('message')}</span>
        <span class="tc-conversation-copy"><strong>${e(item.label)}</strong><small data-team-chat-preview>${e(summary?.latest?.body.replace(/\s+/g,' ').slice(0,65)||'No messages yet')}</small></span>
        <span class="tc-conversation-meta"><time data-team-chat-preview-time>${e(time(summary?.latest?.created_at))}</time><span data-team-chat-conversation-count>${summary?.count||''}</span></span>
    </a></li>`;
}
export default function teamChat(req,res) {
    const {user,chosen,messages,csrf,viewer,endpoint,workspace,activeConversation,conversationTitle,conversationDescription,directory,conversationSummaries,hasOlder,canClear}=req.teamChat;
    const group = kind => directory.filter(item=>item.kind===kind).map(item=>conversation(item,conversationSummaries[item.key],endpoint,item.key===activeConversation)).join('');
    return res.send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${e(pageTitle('Team Chat'))}</title><link rel="stylesheet" href="/css/global.css"><link rel="stylesheet" href="/css/team-chat-workspace.css"></head>
<body class="team-chat-body"><div class="team-chat-shell" data-team-chat-shell data-endpoint="${e(endpoint)}" data-viewer="${e(viewer)}">
    <aside class="team-chat-sidebar" aria-label="Conversations" id="tc-sidebar">
        <header class="tc-brand"><a href="${e(workspace)}" class="tc-back">${icon('back')} Workspace</a><div><span class="tc-brand-mark">U</span><span><strong>Team Chat</strong><small>ULLMS · Internal communication</small></span></div></header>
        <div class="tc-search"><label for="tc-search" class="sr-only">Find conversation</label>${icon('search')}<input id="tc-search" type="search" placeholder="Find a conversation" autocomplete="off"></div>
        <nav class="tc-conversations" aria-label="Available conversations">
            <section class="tc-channel-section" data-kind="direct"><h2>${canClear?'Private conversations':'Private contact'}</h2><ul data-team-chat-directory="direct">${group('direct')}</ul><p class="tc-directory-empty"${directory.some(x=>x.kind==='direct')?' hidden':''}>No private conversations yet.</p></section>
            <section class="tc-channel-section" data-kind="channel"><h2>Team channels</h2><ul data-team-chat-directory="channel">${group('channel')}</ul></section>
        </nav>
        <footer class="tc-account"><span class="tc-avatar">${e(initial(user.name||user.username))}</span><span><strong>${e(user.name||user.username)}</strong><small>${e(chosen[1])} · Signed in</small></span><span class="tc-account-dot" aria-label="Signed in"></span></footer>
    </aside>
    <main class="team-chat-main" aria-label="Conversation">
        <section class="team-chat-pane">
            <header class="team-chat-thread-header"><button class="tc-mobile-menu" type="button" data-team-chat-mobile aria-controls="tc-sidebar" aria-expanded="false" aria-label="Show conversations">${icon('back')}</button><span class="tc-thread-icon">${icon(activeConversation.startsWith('d:')?'lock':'message')}</span><div class="tc-thread-title"><h1 data-team-chat-title>${e(conversationTitle)}</h1><p data-team-chat-description>${e(conversationDescription)}</p></div><span class="tc-connection"><i aria-hidden="true"></i><span data-team-chat-status role="status">Connected</span></span>${canClear?'<details class="tc-admin-menu"><summary aria-label="Administration options">'+icon('more')+'</summary><button type="button" data-team-chat-clear>Clear all messages</button></details>':''}</header>
            <div class="tc-history"><button type="button" data-team-chat-older${hasOlder?'':' hidden'}>Load earlier messages</button><span data-team-chat-count>${messages.length} recent messages</span></div>
            <ol class="team-chat-list" aria-label="Messages" data-team-chat-messages data-team-chat-conversation="${e(activeConversation)}">${messages.length?messages.map(messageCard).join(''):'<li class="team-chat-empty" data-team-chat-empty>'+icon('message')+'<strong>No messages yet</strong><p>Start with an update, question or useful link.</p></li>'}</ol>
            <button type="button" class="tc-jump" data-team-chat-jump hidden>Jump to latest ↓</button>
            <form class="team-chat-composer" method="POST" action="${e(endpoint)}">
                <input type="hidden" name="_csrf" value="${e(csrf)}"><input type="hidden" name="action" value="send"><input type="hidden" name="conversation" value="${e(activeConversation)}">
                <label for="teamMessage">Message <span data-team-chat-compose-recipient>${e(conversationTitle)}</span></label>
                <div class="tc-compose-row"><textarea id="teamMessage" name="body" maxlength="2000" rows="2" placeholder="Write your message…" dir="auto" required></textarea><button type="submit" class="tc-send">${icon('send')}<span>Send</span></button></div>
                <div class="tc-compose-footer"><span data-team-chat-compose-status role="status">Enter to send · Shift + Enter for a new line</span><span><span data-team-chat-counter>0</span>/2,000</span></div>
            </form>
        </section>
    </main></div><script type="module" src="/js/team-chat-workspace.js"></script></body></html>`);
}
