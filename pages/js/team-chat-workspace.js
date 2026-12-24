import { messageParts } from './team-chat-links.js';

const shell = document.querySelector('[data-team-chat-shell]');
if (shell) init(shell);
function init(shell) {
    const $ = selector => shell.querySelector(selector);
    const endpoint = shell.dataset.endpoint, list = $('[data-team-chat-messages]');
    const form = $('.team-chat-composer'), textarea = form.elements.body, send = form.querySelector('button[type=submit]');
    const status = $('[data-team-chat-status]'), composeStatus = $('[data-team-chat-compose-status]');
    const search = $('#tc-search'), jump = $('[data-team-chat-jump]'), older = $('[data-team-chat-older]');
    let active = list.dataset.teamChatConversation, generation = 0, timer, controller, blocked = false, sending = false;
    let history = [], latest = [], lastSignature = '', editing = false, loadingOlder = false;
    const drafts = new Map();
    const time = value => { const date = new Date(value);return !value||Number.isNaN(date.getTime())?'':date.toLocaleString('en-GB',{timeZone:'Asia/Colombo',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}); };
    function el(tag, cls, text) {const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
    function paintText(node, value) {
        node.replaceChildren(...messageParts(value).map(part=>{
            if(!part.href)return document.createTextNode(part.text);
            const a=el('a','',part.text);a.href=part.href;a.target='_blank';a.rel='noopener noreferrer';return a;
        }));
    }
    const nearBottom = () => list.scrollHeight-list.scrollTop-list.clientHeight<65;
    const bottom = () => {list.scrollTop=list.scrollHeight;jump.hidden=true;};
    function updateCounter(){ $('[data-team-chat-counter]').textContent=String(textarea.value.length); }
    function paintMessage(message) {
        const item=el('li','team-chat-message'+(message.mine?' is-mine':''));
        item.dataset.teamChatMessage='';item.dataset.messageId=message.id;item.dataset.messageConversation=message.conversation_key;item.dataset.messageBody=message.body;
        const avatar=el('span','tc-avatar',String(message.sender_name||'?').slice(0,1).toUpperCase());avatar.setAttribute('aria-hidden','true');
        const content=el('div','tc-message-content'), head=el('header');
        head.append(el('strong','',message.mine?'You':message.sender_name),el('span','tc-role',message.sender_role),el('time','',time(message.created_at)));
        if(message.updated_at)head.append(el('span','tc-edited','Edited'));
        const card=el('article','team-chat-message-card'), p=el('p');p.dir='auto';paintText(p,message.body);card.append(p);
        if(message.can_edit||message.can_delete){
            const menu=el('details','team-chat-message-menu'), summary=el('summary','','•••');summary.setAttribute('aria-label','Message actions');const actions=el('div');
            for(const [type,label,allowed] of [['edit','Edit message',message.can_edit],['delete','Delete message',message.can_delete]])if(allowed){const button=el('button','',label);button.type='button';button.dataset['teamChat'+type[0].toUpperCase()+type.slice(1)]='';actions.append(button);}
            menu.append(summary,actions);card.append(menu);
        }
        content.append(head,card);item.append(avatar,content);return item;
    }
    const empty = () => {const n=el('li','team-chat-empty');n.dataset.teamChatEmpty='';n.append(el('strong','','No messages yet'),el('p','','Start with an update, question or useful link.'));return n;};
    function render(force=false){
        if(editing&&!force)return;
        const known=new Set(latest.map(m=>String(m.id)));
        const all=[...history.filter(m=>!known.has(String(m.id))),...latest];
        const signature=JSON.stringify(all);
        if(!force&&signature===lastSignature)return;
        lastSignature=signature;
        const stick=nearBottom(), was=list.scrollTop;
        list.replaceChildren(...(all.length?all.map(paintMessage):[empty()]));
        $('[data-team-chat-count]').textContent=all.length+' loaded messages';
        if(stick||force)bottom();else{list.scrollTop=was;jump.hidden=false;}
    }
    function filter(){
        const q=search.value.trim().toLocaleLowerCase();
        shell.querySelectorAll('[data-team-chat-conversation-key]').forEach(a=>a.parentElement.hidden=!a.textContent.toLocaleLowerCase().includes(q));
    }
    function paintDirectory(data) {
        const existing=new Map([...shell.querySelectorAll('[data-team-chat-conversation-key]')].map(a=>[a.dataset.teamChatConversationKey,a]));
        const keep=new Set(data.directory.map(item=>item.key));
        for(const [key,a] of existing)if(!keep.has(key))a.parentElement.remove();
        for(const item of data.directory){
            let a=existing.get(item.key);
            if(!a){
                const li=el('li');a=el('a','team-chat-conversation');a.dataset.teamChatConversationKey=item.key;a.dataset.conversationKind=item.kind;
                const glyph=el('span','tc-conversation-icon',item.kind==='direct'?'↗':'#');glyph.setAttribute('aria-hidden','true');
                const copy=el('span','tc-conversation-copy'), preview=el('small');preview.dataset.teamChatPreview='';copy.append(el('strong','',item.label),preview);
                const meta=el('span','tc-conversation-meta'), stamp=el('time'), count=el('span');stamp.dataset.teamChatPreviewTime='';count.dataset.teamChatConversationCount='';meta.append(stamp,count);
                a.append(glyph,copy,meta);li.append(a);$('[data-team-chat-directory="'+item.kind+'"]').append(li);
            }
            a.href=endpoint+'?conversation='+encodeURIComponent(item.key);
            a.querySelector('strong').textContent=item.label;
            a.classList.toggle('is-active',item.key===active);
            if(item.key===active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
            const summary=data.conversations[item.key], preview=a.querySelector('[data-team-chat-preview]'), stamp=a.querySelector('[data-team-chat-preview-time]');
            preview.textContent=summary?.latest?.body.replace(/\s+/g,' ').slice(0,65)||'No messages yet';
            stamp.textContent=time(summary?.latest?.created_at);
            a.querySelector('[data-team-chat-conversation-count]').textContent=summary?.count||'';
        }
        $('.tc-directory-empty').hidden=data.directory.some(item=>item.kind==='direct');
        filter();
    }
    function schedule(delay=15000){clearTimeout(timer);if(!document.hidden&&!blocked)timer=setTimeout(refresh,delay);}
    async function request(url,opts={}){
        const res=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},...opts});
        if(res.status===401||res.redirected){blocked=true;clearTimeout(timer);throw new Error('Session expired. Return to your workspace to sign in.');}
        const data=await res.json().catch(()=>null);
        if(!res.ok||!data)throw new Error(data?.error||'Unable to complete the request. Try again.');
        return data;
    }
    async function refresh(force=false){
        if(document.hidden||blocked)return;
        clearTimeout(timer);
        if(controller){if(!force)return;controller.abort();}
        const ctl=new AbortController();controller=ctl;const g=generation;
        try{
            const data=await request(endpoint+'?view=messages&conversation='+encodeURIComponent(active),{signal:ctl.signal});
            if(g!==generation||ctl.signal.aborted)return;
            if (shell.dataset.viewer && data.viewer !== shell.dataset.viewer) { blocked=true;list.replaceChildren(el('li','team-chat-empty','Account changed. Return to your workspace.'));shell.querySelectorAll('[data-team-chat-directory]').forEach(n=>n.replaceChildren());textarea.value='';drafts.clear();send.disabled=true;status.textContent='Account changed';return; }
            latest=data.messages;
            if(!history.length)older.hidden=!data.hasOlder;
            paintDirectory(data);
            $('[data-team-chat-title]').textContent=data.active.label;
            $('[data-team-chat-description]').textContent=data.active.description;
            $('[data-team-chat-compose-recipient]').textContent=data.active.label;
            render();status.textContent='Connected';
        }catch(err){if(!ctl.signal.aborted&&g===generation)status.textContent=err.message;}
        finally{if(controller===ctl){controller=null;schedule();}}
    }
    function select(key,push=true){
        if(!key||key===active){shell.classList.remove('tc-show-list');return;}
        if(sending||editing){composeStatus.textContent='Finish the current message action before switching.';return;}
        drafts.set(active,textarea.value);generation++;controller?.abort();controller=null;clearTimeout(timer);active=key;history=[];latest=[];lastSignature='';loadingOlder=false;
        form.elements.conversation.value=key;list.dataset.teamChatConversation=key;textarea.value=drafts.get(key)||'';updateCounter();
        shell.classList.remove('tc-show-list');$('[data-team-chat-mobile]').setAttribute('aria-expanded','false');older.hidden=true;
        list.replaceChildren(el('li','team-chat-empty','Loading conversation…'));status.textContent='Updating…';composeStatus.textContent='Enter to send · Shift + Enter for a new line';
        const link=[...shell.querySelectorAll('[data-team-chat-conversation-key]')].find(a=>a.dataset.teamChatConversationKey===key);
        if(link){$('[data-team-chat-title]').textContent=link.querySelector('strong').textContent;$('[data-team-chat-description]').textContent='Loading…';}
        if(push)window.history.pushState(null,'',endpoint+'?conversation='+encodeURIComponent(key));
        refresh(true);
    }
    search.addEventListener('input',filter);
    $('[data-team-chat-mobile]').addEventListener('click',()=>{shell.classList.add('tc-show-list');$('[data-team-chat-mobile]').setAttribute('aria-expanded','true');search.focus();});
    shell.addEventListener('click',event=>{
        const link=event.target.closest('[data-team-chat-conversation-key]');
        if(link&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){event.preventDefault();select(link.dataset.teamChatConversationKey);return;}
        const edit=event.target.closest('[data-team-chat-edit]'),remove=event.target.closest('[data-team-chat-delete]');
        if(edit)startEdit(edit.closest('[data-team-chat-message]'));
        if(remove)deleteMessage(remove.closest('[data-team-chat-message]'));
        if(event.target.closest('[data-team-chat-clear]'))clearAll();
    });
    window.addEventListener('popstate',()=>{const key=new URL(location.href).searchParams.get('conversation');if(key)select(key,false);else location.reload();});
    jump.addEventListener('click',bottom);list.addEventListener('scroll',()=>{if(nearBottom())jump.hidden=true;},{passive:true});
    older.addEventListener('click',async()=>{
        if(loadingOlder||editing)return;
        const id=list.querySelector('[data-message-id]')?.dataset.messageId;if(!id)return;
        loadingOlder=true;older.disabled=true;const g=generation;
        try{const d=await request(endpoint+'?view=messages&conversation='+encodeURIComponent(active)+'&before='+encodeURIComponent(id));if(g!==generation)return;
            const height=list.scrollHeight;history=[...d.messages,...history];older.hidden=!d.hasOlder;render();list.scrollTop+=list.scrollHeight-height;
        }catch(err){if(g===generation)status.textContent=err.message;}
        finally{if(g===generation){loadingOlder=false;older.disabled=false;}}
    });
    async function action(payload){return request(endpoint,{method:'POST',body:new URLSearchParams({_csrf:form.elements._csrf.value,conversation:active,...payload})});}
    function startEdit(row){
        if(sending||editing||!row)return;editing=true;
        const card=row.querySelector('.team-chat-message-card'), p=card.querySelector('p'), editor=el('form','tc-edit'), input=el('textarea');input.value=row.dataset.messageBody;input.maxLength=2000;input.required=true;
        const actions=el('div'),cancel=el('button','','Cancel'),save=el('button','','Save');cancel.type='button';save.type='submit';actions.append(cancel,save);editor.append(input,actions);p.replaceWith(editor);row.querySelector('details')?.removeAttribute('open');input.focus();
        cancel.addEventListener('click',()=>{editing=false;editor.replaceWith(p);render(true);});
        editor.addEventListener('submit',async e=>{e.preventDefault();save.disabled=true;try{const d=await action({action:'edit',id:row.dataset.messageId,body:input.value});editing=false;for(const m of [...latest,...history])if(String(m.id)===row.dataset.messageId){m.body=d.body;m.updated_at=d.updated_at;} render(true);refresh(true);}catch(err){status.textContent=err.message;save.disabled=false;}});
    }
    async function deleteMessage(row){if(!row||editing||sending||!confirm('Delete this message?'))return;try{await action({action:'delete',id:row.dataset.messageId});history=history.filter(m=>String(m.id)!==row.dataset.messageId);latest=latest.filter(m=>String(m.id)!==row.dataset.messageId);render();refresh(true);}catch(err){status.textContent=err.message;}}
    async function clearAll(){if(editing||sending||!confirm('Clear every Team Chat conversation, including private messages? This action cannot be undone in chat.'))return;try{await action({action:'clear'});history=[];latest=[];render(true);refresh(true);}catch(err){status.textContent=err.message;}}
    textarea.addEventListener('input',updateCounter);
    textarea.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();form.requestSubmit();}});
    form.addEventListener('submit',async event=>{
        event.preventDefault();if(sending||blocked||!textarea.value.trim())return;
        sending=true;send.disabled=true;const snapshot=textarea.value;composeStatus.textContent='Sending…';
        try{await action({action:'send',body:snapshot});if(textarea.value===snapshot)textarea.value='';updateCounter();composeStatus.textContent='Message sent.';bottom();await refresh(true);}
        catch(err){composeStatus.textContent=err.message+' Your draft is kept.';}
        finally{sending=false;send.disabled=false;}
    });
    document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(document.hidden){controller?.abort();controller=null;}else refresh(true);});
    updateCounter();bottom();refresh();
}
