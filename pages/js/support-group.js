(() => {
    'use strict';
    const badges = [...document.querySelectorAll('[data-support-group-url]')];
    const room = document.querySelector('[data-support-group-room]');
    if (!room && !badges.length) return;
    const endpoint = room?.dataset.roomUrl || badges[0].dataset.supportGroupUrl;
    let stopped = false, timer, busy = false, queued = false;
    const updateBadges = value => {
        const count = Math.max(0, Number(value) || 0);
        const label = count > 99 ? '99+' : String(count);
        for (const badge of badges) {
            badge.hidden = !count;
            badge.textContent = label;
            badge.setAttribute('aria-label', count + ' unread team messages');
        }
        const unread = room?.querySelector('[data-room-unread]');
        if (unread) { unread.hidden = !count; unread.textContent = label + ' unread'; }
    };
    async function request(query = '', body) {
        const response = await fetch(endpoint + query, {
            credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
            ...(body ? { method: 'POST', body } : {})
        });
        if (response.redirected || [401,403].includes(response.status)) {
            stopped = true;
            throw new Error('Session expired or access changed. Refresh to continue.');
        }
        const data = await response.json().catch(() => null);
        if (!response.ok || !data) throw new Error(data?.error || 'Team chat is temporarily unavailable.');
        return data;
    }
    const schedule = (fn, ms) => {
        clearTimeout(timer);
        if (!stopped && !document.hidden) timer = setTimeout(fn, ms);
    };
    if (!room || room.dataset.history === 'true') {
        const count = async () => {
            if (busy || stopped || document.hidden) return;
            busy = true;
            let delay = 60000;
            try { updateBadges((await request('?mode=count')).unread); }
            catch { delay = 120000; }
            finally { busy = false; schedule(count, delay); }
        };
        document.addEventListener('visibilitychange', () => {
            clearTimeout(timer);
            if (!document.hidden) count();
        });
        count();
        return;
    }
    const scroll = room.querySelector('[data-room-scroll]');
    const list = room.querySelector('[data-room-messages]');
    const jump = room.querySelector('[data-room-jump]');
    const status = room.querySelector('[data-room-status]');
    const form = room.querySelector('[data-room-compose]');
    const markForm = room.querySelector('[data-room-mark]');
    const textarea = form.querySelector('textarea');
    const sendButton = form.querySelector('button[type=submit]');
    const keyField = form.elements.clientKey;
    const composeStatus = room.querySelector('[data-room-compose-status]');
    const csrf = form.elements._csrf?.value || '';
    const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone:'Asia/Colombo', dateStyle:'medium', timeStyle:'short' });
    const roles = { admin:'Admin', manager:'Manager', support:'Support' };
    let lastId = Number(room.dataset.lastId) || 0, lastAck = 0, reading = false, sending = false, scrollTimer;
    function element(tag, className, text) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (text !== undefined) el.textContent = text;
        return el;
    }
    function appendMessage(message) {
        const id = Number(message.id);
        if (!Number.isSafeInteger(id) || id <= lastId) return;
        list.querySelector('[data-room-empty]')?.remove();
        const role = roles[message.senderRole] || 'Team';
        const li = element('li', 'sg-message' + (message.mine ? ' is-mine' : ''));
        li.dataset.messageId = String(id);
        const avatar = element('span','sg-avatar',role[0]);
        avatar.setAttribute('aria-hidden','true'); avatar.dataset.role = message.senderRole;
        const card = element('article','sg-message-card');
        const head = element('header');
        const name = element('strong','',message.senderName + (message.mine ? ' · You' : ''));
        const roleChip = element('span','sg-role',role); roleChip.dataset.role = message.senderRole;
        head.append(name,roleChip);
        const date = new Date(message.createdAt);
        if (Number.isFinite(date.getTime())) {
            const time = element('time','',dateFormat.format(date));
            time.dateTime = date.toISOString(); head.append(time);
        }
        const body = element('p','',message.body); body.dir = 'auto';
        card.append(head,body); li.append(avatar,card); list.append(li);
        lastId = id;
    }
    const nearBottom = () => scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 60;
    const toBottom = () => { scroll.scrollTop = scroll.scrollHeight; jump.hidden = true; };
    async function markRead(force = false) {
        if (reading || stopped || document.hidden || !lastId || lastAck >= lastId || (!force && !nearBottom())) return;
        reading = true;
        const through = lastId;
        try {
            const data = await request('', new URLSearchParams({ action:'read', through:String(through), _csrf:csrf }));
            lastAck = through; updateBadges(data.unread);
        } catch (error) { status.textContent = error.message; }
        finally { reading = false; }
    }
    function trimHistory() {
        if (!nearBottom() || list.childElementCount <= 240) return;
        while (list.childElementCount > 240) list.firstElementChild.remove();
        const first = list.firstElementChild?.dataset.messageId;
        if (!first) return;
        const link = element('a','','Load older messages');
        link.href = endpoint + '?before=' + encodeURIComponent(first);
        room.querySelector('.sg-history-link').replaceChildren(link);
    }
    async function poll() {
        if (stopped || document.hidden) return;
        if (busy) { queued = true; return; }
        busy = true;
        let delay = 15000;
        try {
            const data = await request('?mode=updates&after=' + lastId);
            const wasBottom = nearBottom();
            const before = lastId;
            for (const message of data.messages || []) appendMessage(message);
            updateBadges(data.unread);
            if (before === 0 && data.hasMore && list.firstElementChild?.dataset.messageId) {
                const link = element('a','','Load older messages');
                link.href = endpoint + '?before=' + encodeURIComponent(list.firstElementChild.dataset.messageId);
                room.querySelector('.sg-history-link').replaceChildren(link);
            }
            if (markForm) markForm.elements.through.value = String(lastId);
            if (wasBottom) {
                toBottom(); trimHistory(); toBottom();
                if (!data.hasMore || before === 0) await markRead();
            } else if (lastId > before) jump.hidden = false;
            status.textContent = 'Private team conversation';
            if (data.hasMore && before !== 0) delay = 100;
        } catch (error) { status.textContent = error.message; delay = 30000; }
        finally {
            busy = false;
            if (queued) { queued = false; delay = 100; }
            schedule(poll, delay);
        }
    }
    function updateLength() { room.querySelector('[data-room-length]').textContent = textarea.value.length + ' / 2000'; }
    textarea.addEventListener('input', updateLength);
    markForm?.addEventListener('submit', event => { event.preventDefault(); markRead(true); });
    jump.addEventListener('click', () => { toBottom(); markRead(); });
    scroll.addEventListener('scroll', () => {
        if (!nearBottom()) return;
        jump.hidden = true;
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => markRead(), 300);
    }, { passive: true });
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (sending || stopped || !textarea.value.trim()) return;
        sending = true; sendButton.disabled = true;
        const snapshot = textarea.value;
        composeStatus.textContent = 'Sending…';
        try {
            const data = await request('', new URLSearchParams(new FormData(form)));
            if (textarea.value === snapshot) textarea.value = '';
            keyField.value = data.nextKey;
            updateLength();
            composeStatus.textContent = 'Message sent.';
            toBottom(); poll();
        } catch (error) { composeStatus.textContent = error.message; }
        finally { sending = false; sendButton.disabled = false; }
    });
    document.addEventListener('visibilitychange', () => {
        clearTimeout(timer);
        if (!document.hidden) poll();
    });
    updateLength(); toBottom();
    poll();
})();
