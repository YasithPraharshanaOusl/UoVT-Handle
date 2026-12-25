import { messageParts } from './team-chat-links.js';
import { icon, roomIcon, initials, shortTime, dayKey, dayLabel } from './team-chat-presentation.js';

const shell=document.querySelector('[data-team-chat-shell]');
if(shell)init(shell);
function init(shell) {
    const $=s=>shell.querySelector(s);
    const endpoint=shell.dataset.endpoint,list=$('[data-team-chat-messages]'),form=$('.team-chat-composer'),textarea=form.elements.body,send=form.querySelector('button[type=submit]');
    const status=$('[data-team-chat-status]'),composeStatus=$('[data-team-chat-compose-status]'),search=$('#tc-search'),jump=$('[data-team-chat-jump]'),older=$('[data-team-chat-older]');
    const threadSearch=$('.tc-thread-search'),queryInput=threadSearch.querySelector('input'),savedButton=$('[data-team-chat-saved]');
    let active=list.dataset.teamChatConversation,generation=0,timer,controller,blocked=false,sending=false,editing=false,loadingOlder=false,working=false;
    let history=[],latest=[],lastSignature='',filterMode='all',query='',savedOnly=false,pin=null,browsingEarlier=false,searchTimer,reply=null,readPending=false;
    const drafts=new Map(),readCursors=new Map();
    const mobile=window.matchMedia('(max-width: 760px)'),mobileButton=$('[data-team-chat-mobile]');
    const composeHint=(isMobile=mobile.matches)=>isMobile?'Tap Send to post · Enter for a new line':'Enter to send · Shift + Enter for a new line';
    function showConversations(focusSearch=false){
        shell.classList.add('tc-show-list');mobileButton.setAttribute('aria-expanded','true');
        if(focusSearch)search.focus();
        else ($('.team-chat-conversation.is-active')||$('.team-chat-conversation')||search).focus({preventScroll:true});
    }
    function showThread(){
        const wasOpen=shell.classList.contains('tc-show-list');shell.classList.remove('tc-show-list');mobileButton.setAttribute('aria-expanded','false');
        if(wasOpen&&mobile.matches)mobileButton.focus({preventScroll:true});
    }
    // On browsers whose software keyboard overlays the layout viewport, keep the composer visible.
    function fitViewport(){
        if(mobile.matches&&window.visualViewport) shell.style.setProperty('--tc-visual-height',Math.round(window.visualViewport.height)+'px');
        else shell.style.removeProperty('--tc-visual-height');
    }
    window.visualViewport?.addEventListener('resize',fitViewport,{passive:true});
    mobile.addEventListener('change',e=>{fitViewport();if(composeStatus.textContent===composeHint(!e.matches))composeStatus.textContent=composeHint();if(!mobile.matches)showThread();});
    fitViewport();composeStatus.textContent=composeHint();
    function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
    function paintText(node,value){
        node.replaceChildren(...messageParts(value).map(part=>{if(!part.href)return document.createTextNode(part.text);const a=el('a','',part.text);a.href=part.href;a.target='_blank';a.rel='noopener noreferrer';return a;}));
    }
    function button(action,label,glyph){const b=el('button');b.type='button';b.setAttribute('data-team-chat-'+action,'');b.title=label;b.setAttribute('aria-label',label);b.innerHTML=icon(glyph);return b;}
    const nearBottom=()=>list.scrollHeight-list.scrollTop-list.clientHeight<85;
    const bottom=()=>{list.scrollTop=list.scrollHeight;jump.hidden=!browsingEarlier;};
    function updateCounter(){ $('[data-team-chat-counter]').textContent=String(textarea.value.length); }
    function paintMessage(m){
        const item=el('li','team-chat-message'+(m.mine?' is-mine':''));
        Object.assign(item.dataset,{teamChatMessage:'',messageId:m.id,messageConversation:m.conversation_key,messageBody:m.body,messageName:m.mine?'You':m.sender_name,messageSaved:String(!!m.saved)});
        const avatar=el('span','tc-avatar',initials(m.sender_name));avatar.setAttribute('aria-hidden','true');avatar.dataset.role=m.sender_role_key||'';
        const content=el('div','tc-message-content'),head=el('header'),role=el('span','tc-role',m.sender_role);
        role.dataset.role=m.sender_role_key||'';
        const time=el('time','',shortTime(m.created_at));time.dateTime=String(m.created_at||'');
        head.append(el('strong','',m.mine?'You':m.sender_name),role,time);
        if(m.updated_at)head.append(el('span','tc-edited','Edited'));
        content.append(head);
        if(m.reply){const quote=el('button','tc-quote');quote.type='button';quote.dataset.teamChatGoto=m.reply.id;quote.append(el('strong','',m.reply.sender),el('span','',m.reply.body));content.append(quote);}
        const card=el('article','team-chat-message-card'),p=el('p');p.dir='auto';paintText(p,m.body);card.append(p);content.append(card);
        const actions=el('div','tc-message-actions');actions.append(button('reply','Reply','reply'),button('bookmark',m.saved?'Remove bookmark':'Save message','bookmark'));
        const menu=el('details','team-chat-message-menu'),summary=el('summary');summary.innerHTML=icon('more');summary.setAttribute('aria-label','Message actions');
        const opts=el('div');
        for(const [type,label,allowed] of [['pin','Pin message',shell.dataset.canPin==='true'],['edit','Edit message',m.can_edit],['delete','Delete message',m.can_delete],['copy','Copy message',true]]){
            if(!allowed)continue;const b=el('button','',label);b.type='button';b.setAttribute('data-team-chat-'+type,'');opts.append(b);
        }
        menu.append(summary,opts);actions.append(menu);item.append(avatar,content,actions);return item;
    }
    function empty(){const n=el('li','team-chat-empty');n.dataset.teamChatEmpty='';const glyph=el('span');glyph.innerHTML=icon(query?'search':savedOnly?'bookmark':'message');n.append(glyph,el('strong','',query?'No matching messages':savedOnly?'No saved messages':'Start the conversation'),el('p','',query?'Try a different search.':savedOnly?'Save messages using the bookmark icon.':'Share an update, ask a question or send a useful link.'));return n;}
    function render(force=false){
        if(editing&&!force)return;
        const known=new Set(latest.map(m=>String(m.id))),all=[...history.filter(m=>!known.has(String(m.id))),...latest];
        const signature=JSON.stringify([all,query,savedOnly,browsingEarlier]);if(!force&&signature===lastSignature)return;
        lastSignature=signature;
        const stick=nearBottom(),was=list.scrollTop,content=[];let day='';
        for(const m of all){const key=dayKey(m.created_at);if(key&&key!==day){const n=el('li','tc-day');n.append(el('span','',dayLabel(m.created_at)));content.push(n);day=key;}content.push(paintMessage(m));}
        list.replaceChildren(...(content.length?content:[empty()]));
        $('[data-team-chat-count]').textContent=query||savedOnly?all.length+' matching messages':browsingEarlier?'Earlier messages':'';
        if(stick||force)bottom();else{list.scrollTop=was;jump.hidden=false;}
    }
    function filter(){
        let visible=0;const q=search.value.trim().toLocaleLowerCase();
        shell.querySelectorAll('[data-team-chat-conversation-key]').forEach(a=>{const match=a.textContent.toLocaleLowerCase().includes(q)&&(filterMode==='all'||Number(a.dataset[filterMode])>0);a.parentElement.hidden=!match;if(match)visible++;});
        $('.tc-filter-empty').hidden=visible>0||filterMode==='all'&&!q;
    }
    function paintDirectory(data){
        const existing=new Map([...shell.querySelectorAll('[data-team-chat-conversation-key]')].map(a=>[a.dataset.teamChatConversationKey,a]));
        const keep=new Set(data.directory.map(item=>item.key));
        for(const [key,a] of existing)if(!keep.has(key))a.parentElement.remove();
        for(const item of data.directory){
            let a=existing.get(item.key);
            if(!a){
                const li=el('li');a=el('a','team-chat-conversation');a.dataset.teamChatConversationKey=item.key;a.dataset.conversationKind=item.kind;
                const glyph=el('span','tc-conversation-icon');glyph.setAttribute('aria-hidden','true');glyph.innerHTML=icon(roomIcon(item.key,item.kind));
                const copy=el('span','tc-conversation-copy'),preview=el('small');preview.dataset.teamChatPreview='';copy.append(el('strong','',item.label),preview);
                const meta=el('span','tc-conversation-meta'),count=el('span');count.dataset.teamChatConversationCount='';count.setAttribute('aria-label','Unread messages');meta.append(count);a.append(glyph,copy,meta);li.append(a);$('[data-team-chat-directory="'+item.kind+'"]').append(li);
            }
            a.href=endpoint+'?conversation='+encodeURIComponent(item.key);a.querySelector('strong').textContent=item.label;a.classList.toggle('is-active',item.key===active);
            if(item.key===active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
            const summary=data.conversations[item.key];a.querySelector('[data-team-chat-preview]').textContent=summary?.latest?.body.replace(/\s+/g,' ').slice(0,65)||'';
            a.dataset.unread=String(summary?.unread||0);a.dataset.saved=String(summary?.saved||0);
            const count=a.querySelector('[data-team-chat-conversation-count]');count.textContent=summary?.unread||'';count.hidden=!summary?.unread;
        }
        $('.tc-directory-empty').hidden=data.directory.some(item=>item.kind==='direct');filter();
    }
    function paintPin(value){
        pin=value;const bar=$('[data-team-chat-pinned]');bar.hidden=!pin;
        if(pin)bar.querySelector('span').textContent=pin.body.slice(0,140);
    }
    function schedule(delay=15000){clearTimeout(timer);if(!document.hidden&&!blocked&&!browsingEarlier)timer=setTimeout(refresh,delay);}
    async function request(url,opts={}){
        const res=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},...opts});
        if(res.status===401||res.redirected){block('Session expired. Return to your workspace to sign in.');throw new Error('Session expired.');}
        const data=await res.json().catch(()=>null);if(!res.ok||!data)throw new Error(data?.error||'Unable to complete the request. Try again.');return data;
    }
    function block(reason){
        blocked=true;clearTimeout(timer);list.replaceChildren(el('li','team-chat-empty',reason));shell.querySelectorAll('[data-team-chat-directory]').forEach(n=>n.replaceChildren());textarea.value='';drafts.clear();send.disabled=true;status.textContent=reason;paintPin(null);setReply(null);
    }
    function validViewer(data){if(shell.dataset.viewer&&data.viewer!==shell.dataset.viewer){block('Account changed. Return to your workspace.');return false;}return true;}
    function url(before){const p=new URLSearchParams({view:'messages',conversation:active});if(query)p.set('q',query);if(savedOnly)p.set('saved','1');if(before)p.set('before',before);return endpoint+'?'+p;}
    async function action(payload,room=active){return request(endpoint,{method:'POST',body:new URLSearchParams({_csrf:form.elements._csrf.value,conversation:room,...payload})});}
    async function markRead(){
        if(blocked||document.hidden||query||savedOnly||browsingEarlier||readPending||!nearBottom()||!latest.length)return;
        const room=active,id=latest.at(-1).id,prior=readCursors.get(room);
        if(prior&&Number(prior)>=Number(id))return;
        readPending=true;try{await action({action:'read',id},room);readCursors.set(room,id);if(room===active){
            const link=[...shell.querySelectorAll('[data-team-chat-conversation-key]')].find(x=>x.dataset.teamChatConversationKey===room);
            if(link){link.dataset.unread='0';link.querySelector('[data-team-chat-conversation-count]').hidden=true;filter();}
        }}catch{}finally{readPending=false;}
    }
    async function refresh(force=false){
        if(document.hidden||blocked||browsingEarlier)return;clearTimeout(timer);
        if(controller){if(!force)return;controller.abort();}
        const ctl=new AbortController();controller=ctl;const g=generation;
        try{const data=await request(url(),{signal:ctl.signal});if(g!==generation||ctl.signal.aborted||!validViewer(data))return;
            latest=data.messages;if(!history.length)older.hidden=!data.hasOlder;paintDirectory(data);paintPin(data.pin);
            $('[data-team-chat-title]').textContent=data.active.label;$('[data-team-chat-description]').textContent=data.active.description;textarea.placeholder='Message '+data.active.label+'…';
            $('.tc-thread-icon').innerHTML=icon(roomIcon(active,data.active.kind));render();status.textContent='Connected';markRead();
        }catch(err){if(!ctl.signal.aborted&&g===generation&&!blocked)status.textContent=err.message;}
        finally{if(controller===ctl){controller=null;schedule();}}
    }
    function resetView(){
        generation++;controller?.abort();controller=null;clearTimeout(timer);history=[];latest=[];lastSignature='';loadingOlder=false;older.disabled=false;older.hidden=true;browsingEarlier=false;jump.hidden=true;
    }
    function setReply(value){
        reply=value;form.elements.reply_to.value=reply?.id||'';$('.tc-reply-preview').hidden=!reply;
        if(reply){$('[data-tc-reply-name]').textContent=reply.name;$('[data-tc-reply-body]').textContent=reply.body;}
    }
    function setMode(nextQuery,nextSaved){
        if(sending||editing||working)return;
        query=nextQuery;savedOnly=nextSaved;savedButton.setAttribute('aria-pressed',String(savedOnly));resetView();
        list.replaceChildren(el('li','team-chat-empty','Loading messages…'));refresh(true);
    }
    function select(key,push=true){
        if(!key||key===active){showThread();if(key&&filterMode==='saved'&&!savedOnly)setMode('',true);return;}
        if(sending||editing||working){composeStatus.textContent='Finish the current message action before switching.';return;}
        drafts.set(active,{body:textarea.value,reply});resetView();active=key;query='';savedOnly=filterMode==='saved';queryInput.value='';threadSearch.hidden=true;savedButton.setAttribute('aria-pressed',String(savedOnly));$('[data-team-chat-search-open]').setAttribute('aria-expanded','false');paintPin(null);
        const draft=drafts.get(key);form.elements.conversation.value=key;list.dataset.teamChatConversation=key;textarea.value=draft?.body||'';setReply(draft?.reply||null);updateCounter();
        showThread();
        list.replaceChildren(el('li','team-chat-empty','Loading conversation…'));status.textContent='Updating…';composeStatus.textContent=composeHint();
        const link=[...shell.querySelectorAll('[data-team-chat-conversation-key]')].find(a=>a.dataset.teamChatConversationKey===key);
        if(link){shell.querySelectorAll('[data-team-chat-conversation-key]').forEach(a=>{a.classList.toggle('is-active',a===link);if(a===link)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});$('[data-team-chat-title]').textContent=link.querySelector('strong').textContent;$('[data-team-chat-description]').textContent='';textarea.placeholder='Message '+link.querySelector('strong').textContent+'…';}
        if(push)window.history.pushState(null,'',endpoint+'?conversation='+encodeURIComponent(key));refresh(true);
    }
    search.addEventListener('input',filter);
    shell.querySelectorAll('[data-tc-filter]').forEach(b=>b.addEventListener('click',()=>{filterMode=b.dataset.tcFilter;shell.querySelectorAll('[data-tc-filter]').forEach(n=>n.setAttribute('aria-pressed',String(n===b)));filter();}));
    document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(mobile.matches)showConversations(true);else search.focus();}});
    mobileButton.addEventListener('click',()=>showConversations());
    $('[data-team-chat-search-open]').addEventListener('click',()=>{threadSearch.hidden=!threadSearch.hidden;$('[data-team-chat-search-open]').setAttribute('aria-expanded',String(!threadSearch.hidden));if(!threadSearch.hidden)queryInput.focus();else{queryInput.value='';setMode('',savedOnly);}});
    $('[data-team-chat-search-close]').addEventListener('click',()=>{threadSearch.hidden=true;queryInput.value='';$('[data-team-chat-search-open]').setAttribute('aria-expanded','false');setMode('',savedOnly);});
    queryInput.addEventListener('input',()=>{clearTimeout(searchTimer);const g=generation;searchTimer=setTimeout(()=>{if(g===generation)setMode(queryInput.value.trim(),savedOnly);},300);});
    savedButton.addEventListener('click',()=>setMode(query,!savedOnly));
    $('[data-tc-reply-cancel]').addEventListener('click',()=>setReply(null));
    async function gotoMessage(id){
        const row=[...list.querySelectorAll('[data-message-id]')].find(n=>n.dataset.messageId===String(id));
        if(row){row.scrollIntoView({block:'center'});row.tabIndex=-1;row.focus({preventScroll:true});return;}
        if(!id||working||sending||editing||!Number.isSafeInteger(Number(id)))return;
        working=true;resetView();query='';savedOnly=false;queryInput.value='';savedButton.setAttribute('aria-pressed','false');const g=generation;
        try{const data=await request(url(Number(id)+1));if(g!==generation||!validViewer(data))return;
            latest=data.messages;browsingEarlier=true;older.hidden=!data.hasOlder;render(true);jump.hidden=false;
            const target=[...list.querySelectorAll('[data-message-id]')].find(n=>n.dataset.messageId===String(id));if(target){target.scrollIntoView({block:'center'});target.tabIndex=-1;target.focus({preventScroll:true});}else composeStatus.textContent='That message is no longer available.';
        }catch(err){composeStatus.textContent=err.message;refresh(true);}finally{working=false;}
    }
    async function toggle(row,type){
        if(!row||sending||editing||working)return;working=true;const g=generation;
        try{await action({action:type,id:row.dataset.messageId,enabled:type==='bookmark'?String(row.dataset.messageSaved!=='true'):'true'});
            if(g===generation){if(browsingEarlier){const m=[...history,...latest].find(x=>String(x.id)===row.dataset.messageId);if(type==='bookmark'&&m){m.saved=!m.saved;render(true);}if(type==='pin')paintPin({id:row.dataset.messageId,body:row.dataset.messageBody});}else refresh(true);}
        }catch(err){composeStatus.textContent=err.message;}finally{working=false;}
    }
    shell.addEventListener('click',event=>{
        const link=event.target.closest('[data-team-chat-conversation-key]');if(link&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){event.preventDefault();select(link.dataset.teamChatConversationKey);return;}
        const row=event.target.closest('[data-team-chat-message]');
        if(event.target.closest('[data-team-chat-edit]'))startEdit(row);
        if(event.target.closest('[data-team-chat-delete]'))deleteMessage(row);
        if(event.target.closest('[data-team-chat-clear]'))clearAll();
        if(event.target.closest('[data-team-chat-reply]')&&row){setReply({id:row.dataset.messageId,name:row.dataset.messageName,body:row.dataset.messageBody});textarea.focus();}
        if(event.target.closest('[data-team-chat-bookmark]'))toggle(row,'bookmark');
        if(event.target.closest('[data-team-chat-pin]')){row?.querySelector('details')?.removeAttribute('open');toggle(row,'pin');}
        if(event.target.closest('[data-team-chat-copy]')&&row){row.querySelector('details')?.removeAttribute('open');if(!navigator.clipboard){composeStatus.textContent='Select the message text to copy.';return;}navigator.clipboard.writeText(row.dataset.messageBody).then(()=>composeStatus.textContent='Message copied.').catch(()=>composeStatus.textContent='Copy failed. Select the message text to copy.');}
        const quote=event.target.closest('[data-team-chat-goto]');if(quote)gotoMessage(quote.dataset.teamChatGoto);
        if(event.target.closest('[data-team-chat-pinned-goto]')&&pin)gotoMessage(pin.id);
        if(event.target.closest('[data-team-chat-unpin]')&&pin&&!working){working=true;action({action:'pin',id:pin.id,enabled:'false'}).then(()=>paintPin(null)).catch(err=>composeStatus.textContent=err.message).finally(()=>working=false);}
    });
    window.addEventListener('popstate',()=>{const key=new URL(location.href).searchParams.get('conversation');if(key)select(key,false);else location.reload();});
    jump.addEventListener('click',()=>{if(browsingEarlier){setMode('',false);}else{bottom();markRead();}});
    list.addEventListener('scroll',()=>{if(nearBottom()&&!browsingEarlier){jump.hidden=true;markRead();}},{passive:true});
    older.addEventListener('click',async()=>{
        if(loadingOlder||editing)return;const id=list.querySelector('[data-message-id]')?.dataset.messageId;if(!id)return;
        loadingOlder=true;older.disabled=true;const g=generation;
        try{const d=await request(url(id));if(g!==generation||!validViewer(d))return;const height=list.scrollHeight,oldTop=list.scrollTop;history=[...d.messages,...history];older.hidden=!d.hasOlder;render();list.scrollTop=oldTop+list.scrollHeight-height;}
        catch(err){if(g===generation)status.textContent=err.message;}finally{if(g===generation){loadingOlder=false;older.disabled=false;}}
    });
    function startEdit(row){
        if(sending||editing||working||!row)return;editing=true;
        const card=row.querySelector('.team-chat-message-card'),p=card.querySelector('p'),editor=el('form','tc-edit'),input=el('textarea');input.value=row.dataset.messageBody;input.maxLength=2000;input.required=true;
        const actions=el('div'),cancel=el('button','','Cancel'),save=el('button','','Save');cancel.type='button';save.type='submit';actions.append(cancel,save);editor.append(input,actions);p.replaceWith(editor);row.querySelector('details')?.removeAttribute('open');input.focus();
        cancel.addEventListener('click',()=>{editing=false;editor.replaceWith(p);render(true);});
        editor.addEventListener('submit',async e=>{e.preventDefault();save.disabled=true;try{const d=await action({action:'edit',id:row.dataset.messageId,body:input.value});editing=false;for(const m of [...latest,...history])if(String(m.id)===row.dataset.messageId){m.body=d.body;m.updated_at=d.updated_at;}render(true);refresh(true);}catch(err){status.textContent=err.message;save.disabled=false;}});
    }
    async function deleteMessage(row){if(!row||editing||sending||working||!confirm('Delete this message?'))return;working=true;try{await action({action:'delete',id:row.dataset.messageId});history=history.filter(m=>String(m.id)!==row.dataset.messageId);latest=latest.filter(m=>String(m.id)!==row.dataset.messageId);if(String(pin?.id)===row.dataset.messageId)paintPin(null);render();refresh(true);}catch(err){status.textContent=err.message;}finally{working=false;}}
    async function clearAll(){if(editing||sending||working||!confirm('Clear every Team Chat conversation, including private messages? This action cannot be undone in chat.'))return;working=true;try{await action({action:'clear'});history=[];latest=[];paintPin(null);render(true);refresh(true);}catch(err){status.textContent=err.message;}finally{working=false;}}
    textarea.addEventListener('input',updateCounter);
    textarea.addEventListener('keydown',event=>{if(!mobile.matches&&event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();form.requestSubmit();}});
    form.addEventListener('submit',async event=>{
        event.preventDefault();if(sending||blocked||working||!textarea.value.trim())return;
        sending=true;send.disabled=true;const snapshot=textarea.value;composeStatus.textContent='Sending…';
        try{await action({action:'send',body:snapshot,reply_to:reply?.id||''});if(textarea.value===snapshot)textarea.value='';setReply(null);updateCounter();composeStatus.textContent='Message sent.';if(query||savedOnly||browsingEarlier){query='';savedOnly=false;queryInput.value='';savedButton.setAttribute('aria-pressed','false');resetView();}bottom();await refresh(true);}
        catch(err){composeStatus.textContent=err.message+' Your draft is kept.';}finally{sending=false;send.disabled=blocked;}
    });
    document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(document.hidden){controller?.abort();controller=null;}else refresh(true);});
    window.addEventListener('storage',event=>{if(event.key==='ullms-theme')window.ullmsTheme?.applyTheme(event.newValue||'auto');});
    updateCounter();bottom();refresh();
}
