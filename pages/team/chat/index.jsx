import { escapeHtml as e } from '../../../lib/html.js';
import { pageTitle } from '../../../lib/ui-config.js';
import { messageParts } from '../../js/team-chat-links.js';
import { icon, roomIcon, initials, shortTime, dayKey, dayLabel } from '../../js/team-chat-presentation.js';

const text = value => messageParts(value).map(part=>part.href?'<a href="'+e(part.href)+'" target="_blank" rel="noopener noreferrer">'+e(part.text)+'</a>':e(part.text)).join('');
const actionButton=(action,label,glyph)=>`<button type="button" data-team-chat-${action} title="${label}" aria-label="${label}">${icon(glyph)}</button>`;
function messageCard(message,canPin) {
    const name=message.mine?'You':message.sender_name;
    return `<li class="team-chat-message${message.mine?' is-mine':''}" data-team-chat-message data-message-id="${Number(message.id)}" data-message-conversation="${e(message.conversation_key)}" data-message-body="${e(message.body)}" data-message-name="${e(name)}" data-message-saved="${!!message.saved}">
        <span class="tc-avatar" data-role="${e(message.sender_role_key||'')}" aria-hidden="true">${e(initials(message.sender_name))}</span>
        <div class="tc-message-content"><header><strong>${e(name)}</strong><span class="tc-role" data-role="${e(message.sender_role_key||'')}">${e(message.sender_role)}</span><time datetime="${e(String(message.created_at||''))}">${e(shortTime(message.created_at))}</time>${message.updated_at?'<span class="tc-edited">Edited</span>':''}</header>
            ${message.reply?`<button type="button" class="tc-quote" data-team-chat-goto="${Number(message.reply.id)}"><strong>${e(message.reply.sender)}</strong><span>${e(message.reply.body)}</span></button>`:''}
            <article class="team-chat-message-card"><p dir="auto">${text(message.body)}</p></article></div>
        <div class="tc-message-actions">${actionButton('reply','Reply','reply')}${actionButton('bookmark',message.saved?'Remove bookmark':'Save message','bookmark')}
            <details class="team-chat-message-menu"><summary aria-label="Message actions">${icon('more')}</summary><div>${canPin?'<button type="button" data-team-chat-pin>Pin message</button>':''}${message.can_edit?'<button type="button" data-team-chat-edit>Edit message</button>':''}${message.can_delete?'<button type="button" data-team-chat-delete>Delete message</button>':''}<button type="button" data-team-chat-copy>Copy message</button></div></details></div>
    </li>`;
}
function messageList(messages,canPin) {
    if(!messages.length)return '<li class="team-chat-empty" data-team-chat-empty>'+icon('message')+'<strong>Start the conversation</strong><p>Share an update, ask a question or send a useful link.</p></li>';
    let day='';return messages.map(m=>{const key=dayKey(m.created_at);const divider=key&&key!==day?'<li class="tc-day"><span>'+e(dayLabel(m.created_at))+'</span></li>':'';day=key;return divider+messageCard(m,canPin);}).join('');
}
function conversation(item, summary, endpoint, active) {
    return `<li><a class="team-chat-conversation${active?' is-active':''}" data-team-chat-conversation-key="${e(item.key)}" data-conversation-kind="${e(item.kind)}" data-unread="${Number(summary?.unread)||0}" data-saved="${Number(summary?.saved)||0}" href="${e(endpoint)}?conversation=${encodeURIComponent(item.key)}"${active?' aria-current="page"':''}>
        <span class="tc-conversation-icon" aria-hidden="true">${icon(roomIcon(item.key,item.kind))}</span>
        <span class="tc-conversation-copy"><strong>${e(item.label)}</strong><small data-team-chat-preview>${e(summary?.latest?.body.replace(/\s+/g,' ').slice(0,65)||'')}</small></span>
        <span class="tc-conversation-meta"><span data-team-chat-conversation-count${summary?.unread?'':' hidden'} aria-label="Unread messages">${summary?.unread||''}</span></span></a></li>`;
}
export default function teamChat(req,res) {
    const {user,chosen,messages,csrf,viewer,endpoint,workspace,activeConversation,conversationTitle,conversationDescription,directory,conversationSummaries,hasOlder,canClear,pin,canPin}=req.teamChat;
    const group=kind=>directory.filter(item=>item.kind===kind).map(item=>conversation(item,conversationSummaries[item.key],endpoint,item.key===activeConversation)).join('');
    return res.send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content"><meta name="robots" content="noindex, nofollow"><title>${e(pageTitle('Team Chat'))}</title><link rel="stylesheet" href="/css/team-chat-workspace.css"></head>
<body class="team-chat-body"><div class="team-chat-shell" data-team-chat-shell data-endpoint="${e(endpoint)}" data-viewer="${e(viewer)}" data-can-pin="${!!canPin}">
    <aside class="team-chat-sidebar" aria-label="Conversations" id="tc-sidebar">
        <header class="tc-brand"><a href="${e(workspace)}" class="tc-back">${icon('back')} Back to workspace</a><div><span class="tc-brand-mark" aria-hidden="true">U</span><span><strong>ULLMS</strong><small>Team Chat</small></span></div></header>
        <div class="tc-search">${icon('search')}<input id="tc-search" type="search" aria-label="Search conversations" placeholder="Search conversations" autocomplete="off"><kbd>Ctrl K</kbd></div>
        <div class="tc-filters" role="group" aria-label="Filter conversations"><button type="button" data-tc-filter="all" aria-pressed="true">All</button><button type="button" data-tc-filter="unread" aria-pressed="false">Unread</button><button type="button" data-tc-filter="saved" aria-pressed="false">Saved</button></div>
        <nav class="tc-conversations" aria-label="Available conversations">
            <section class="tc-channel-section" data-kind="channel"><h2>Team channels</h2><ul data-team-chat-directory="channel">${group('channel')}</ul></section>
            <section class="tc-channel-section" data-kind="direct"><h2>${canClear?'Direct messages':'Private contact'}</h2><ul data-team-chat-directory="direct">${group('direct')}</ul><p class="tc-directory-empty"${directory.some(x=>x.kind==='direct')?' hidden':''}>No private conversations yet.</p></section>
            <p class="tc-filter-empty" hidden>No matching conversations.</p>
        </nav>
        <footer class="tc-account"><span class="tc-avatar">${e(initials(user.name||user.username))}</span><span><strong>${e(user.name||user.username)}</strong><small>${e(chosen[1])} · Signed in</small></span><span class="tc-account-dot" aria-label="Signed in"></span></footer>
    </aside>
    <main class="team-chat-main" aria-label="Conversation"><section class="team-chat-pane">
        <header class="team-chat-thread-header"><button class="tc-mobile-menu tc-icon-button" type="button" data-team-chat-mobile aria-controls="tc-sidebar" aria-expanded="false" aria-label="Show conversations">${icon('back')}</button><span class="tc-thread-icon">${icon(roomIcon(activeConversation,activeConversation.startsWith('d:')?'direct':'channel'))}</span><div class="tc-thread-title"><h1 data-team-chat-title>${e(conversationTitle)}</h1><p data-team-chat-description>${e(conversationDescription)}</p></div>
            <span class="tc-connection"><i aria-hidden="true"></i><span data-team-chat-status role="status">Connected</span></span>
            <button type="button" class="tc-icon-button" data-team-chat-search-open title="Search messages" aria-label="Search messages" aria-expanded="false">${icon('search')}</button>
            <button type="button" class="tc-icon-button" data-team-chat-saved title="Saved messages in this conversation" aria-label="Saved messages in this conversation" aria-pressed="false">${icon('bookmark')}</button>
            ${canClear?'<details class="tc-admin-menu"><summary aria-label="Administration options">'+icon('more')+'</summary><button type="button" data-team-chat-clear>Clear all messages</button></details>':''}</header>
        <div class="tc-thread-search" hidden><input type="search" aria-label="Search messages in this conversation" placeholder="Search this conversation" maxlength="120"><button type="button" class="tc-icon-button" data-team-chat-search-close aria-label="Close search">${icon('close')}</button></div>
        <div class="tc-pin" data-team-chat-pinned${pin?'':' hidden'}><button type="button" data-team-chat-pinned-goto>${icon('pin')}<strong>Pinned</strong><span>${e(pin?.body?.slice(0,140)||'')}</span></button>${canPin?'<button type="button" data-team-chat-unpin aria-label="Unpin message">'+icon('close')+'</button>':''}</div>
        <div class="tc-history"><button type="button" data-team-chat-older${hasOlder?'':' hidden'}>Load earlier messages</button><span data-team-chat-count aria-live="polite"></span></div>
        <ol class="team-chat-list" aria-label="Messages" data-team-chat-messages data-team-chat-conversation="${e(activeConversation)}">${messageList(messages,canPin)}</ol>
        <button type="button" class="tc-jump" data-team-chat-jump hidden>Jump to latest ↓</button>
        <form class="team-chat-composer" method="POST" action="${e(endpoint)}">
            <input type="hidden" name="_csrf" value="${e(csrf)}"><input type="hidden" name="action" value="send"><input type="hidden" name="conversation" value="${e(activeConversation)}"><input type="hidden" name="reply_to" value="">
            <div class="tc-compose-box"><div class="tc-reply-preview" hidden><span><strong>Replying to <span data-tc-reply-name></span></strong><small data-tc-reply-body></small></span><button type="button" class="tc-icon-button" data-tc-reply-cancel aria-label="Cancel reply">${icon('close')}</button></div>
            <textarea id="teamMessage" name="body" maxlength="2000" rows="2" aria-label="Write a message" placeholder="Message ${e(conversationTitle)}…" dir="auto" required></textarea>
            <div class="tc-compose-footer"><span data-team-chat-compose-status role="status">Enter to send · Shift + Enter for a new line</span><span class="tc-compose-counter"><span data-team-chat-counter>0</span>/2,000</span><button type="submit" class="tc-send">${icon('send')}<span>Send</span></button></div></div>
        </form>
    </section></main></div><script type="module" src="/js/team-chat-workspace.js"></script></body></html>`);
}
