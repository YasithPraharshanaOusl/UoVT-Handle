/* Student and guest support chat panel. site-preferences.js loads this file (and support-widget.css) the first time the chat
   button is pressed; this script then builds the panel next to the button and opens it. What the panel shows is worked out in
   ONE place, render(), from the state object. Layout: header (fixed) / body (messages, quick questions, rating card: the only
   part that scrolls) / foot (message box and buttons). fitPanel() gives the panel the room that is really free above the
   floating buttons, so neither the header nor the last button can be pushed off the screen. */
(function initializeSupportWidget() {
    const controls = document.querySelector('.site-preference-controls');
    const supportTrigger = controls && controls.querySelector('.support-bot-trigger');
    if (!controls || !supportTrigger || controls.querySelector('.support-panel')) return;
    const stars = [1, 2, 3, 4, 5].map(n => `<button type="button" data-support-rating="${n}" aria-label="${n} out of 5 stars">☆</button>`).join('');
    supportTrigger.insertAdjacentHTML('afterend', `
        <section class="support-panel" id="supportPanel" aria-label="Support chat" hidden>
            <header class="support-head">
                <span class="support-avatar" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M7 9h10M7 13h6"></path><path d="M5 19.5 6.5 16H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-7.5L5 19.5Z"></path></svg></span>
                <div class="support-head-text"><h2>ULLMS Support</h2><p class="support-pill" data-support-pill>Checking…</p></div>
                <button class="support-panel-close" type="button" aria-label="Close support chat"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18"></path></svg></button>
            </header>
            <div class="support-body" data-support-body>
                <div class="support-log" data-support-log role="log" aria-live="polite" aria-relevant="additions"></div>
                <div class="support-chips" data-support-chips role="group" aria-label="Quick questions" hidden></div>
                <section class="support-team-rating" data-support-team-rating aria-label="Rate your support experience" hidden>
                    <p>How was your experience with the support team?</p>
                    <div class="support-team-rating-options" data-support-rating-options>${stars}</div>
                    <p class="support-team-rating-message" data-support-rating-message role="status"></p>
                </section>
            </div>
            <div class="support-foot">
                <p class="support-state" data-support-message role="status">Checking support availability…</p>
                <label class="support-field-label" data-support-email-label for="supportGuestEmail" hidden>Email address</label><input id="supportGuestEmail" class="support-email" data-support-email type="email" maxlength="200" placeholder="Your e-mail (so we can reply)" aria-label="Your e-mail" autocomplete="email" hidden>
                <select class="support-email" data-support-category aria-label="Topic" hidden>
                    <option value="other">Select a topic (optional)</option><option value="account">Topic: Account / login</option><option value="problem">Topic: Something is not working</option><option value="resources">Topic: Notes and resources</option>
                </select>
                <form class="support-form" data-support-form hidden>
                    <textarea data-support-input rows="1" maxlength="1000" placeholder="Write your message…" aria-label="Your message" autocomplete="off" enterkeyhint="send"></textarea>
                    <button class="support-send" type="submit" data-support-send disabled aria-label="Send message"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z"></path></svg></button>
                </form>
                <p class="support-count" data-support-count hidden></p>
                <div class="support-confirm" data-support-confirm role="group" aria-label="End this chat?" hidden><span>End this chat? You can start a new one any time.</span>
                    <button class="support-btn support-end" type="button" data-support-end-yes>End chat</button><button class="support-btn" type="button" data-support-end-no>Keep chatting</button></div>
                <div class="support-actions">
                    <button class="support-btn support-primary" type="button" data-support-new hidden>Start a new chat</button>
                    <button class="support-btn" type="button" data-support-human hidden>Talk to the support team</button>
                    <button class="support-btn support-end" type="button" data-support-end hidden>End chat</button>
                    <button class="support-btn" type="button" data-support-retry hidden>Retry connection</button>
                </div>
            </div>
        </section>`);
    supportTrigger.setAttribute('aria-controls', 'supportPanel');
    const pick = selector => controls.querySelector(selector);
    const supportPanel = pick('.support-panel');
    const supportClose = pick('.support-panel-close');
    const [supportPill, supportMessage, supportBody, supportLog, supportChips, supportForm, supportInput, supportSend, supportCount, supportEmail, supportCategory,
        supportHuman, supportNew, supportEnd, supportRetry, supportConfirm, supportTeamRating, supportRatingOptions, supportRatingMessage] =
        ['pill', 'message', 'body', 'log', 'chips', 'form', 'input', 'send', 'count', 'email', 'category', 'human', 'new', 'end', 'retry', 'confirm',
            'team-rating', 'rating-options', 'rating-message'].map(name => pick('[data-support-' + name + ']'));
    // mode: loading | ready | off. `status` and `cid` are what the SERVER last said (they go back in every poll, so an unchanged chat costs one
    // query); `active` is only whether this panel shows that chat. After "Start a new chat" the old closed chat stays in `cid` but `active` is false.
    const support = {
        mode: 'loading', offMessage: '', canRetry: false, signedIn: false, bot: false, greeting: '', note: '', last: 0, cid: 0, status: null, active: false,
        dismissed: 0, rated: false, score: 0, ratingNote: '', canRate: false, ratingConversationId: null, shown: new Set(), idle: 0, bgIdle: 0, failures: 0,
        timer: null, polling: false, again: false, sending: false, confirmEnd: false, unread: 0, offlineMessage: ''
    };
    const supportLabels = {
        bot: 'Chatting with the assistant.', waiting_staff: 'Waiting for the support team. You can close this panel; we will tell you when they reply.',
        open: 'The support team is on this chat.', waiting_student: 'The team replied. Your answer is welcome below.',
        escalated: 'Passed to an admin. We will reply here.', closed: 'This chat has ended. You can start a new one.'
    };
    const supportPills = { bot: 'Assistant', waiting_staff: 'Waiting for the team', open: 'Team is on this chat', waiting_student: 'Team replied', escalated: 'With an admin', closed: 'Chat ended' };
    const quickQuestions = ['Forgot password', 'I cannot sign in', 'Account locked', 'Create an account', 'Find notes and resources']; // only until the server sends its own list (status.quick)
    const EMAIL_LOOKS_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    try { const saved = sessionStorage.getItem('ullms-support-email'); if (saved) supportEmail.value = saved; } catch { /* storage blocked */ }
    try { support.dismissed = Number(sessionStorage.getItem('ullms-support-dismissed')) || 0; } catch { /* storage blocked */ }
    const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text) node.textContent = text; return node; };
    // A button that asks a question: the quick questions under the greeting and the "Did you mean" answers inside a bot message.
    const chipButton = label => { const chip = el('button', 'support-chip', label); chip.type = 'button'; chip.addEventListener('click', () => { sendText(label); }); return chip; };
    function setChips(titles) { supportChips.textContent = ''; titles.forEach(label => supportChips.append(chipButton(label))); } setChips(quickQuestions);
    // Both the display-settings panel and this one grow upward from the button column, so "82 % of the screen" was too tall on short screens (the header went
    // off the top and the last button was cut off). CSS reads --sw-room (the free height above the buttons) and --sw-bottom (phones, where the panel is fixed).
    function fitPanel() {
        const view = window.visualViewport;
        const viewportTop = view ? view.offsetTop : 0;
        const viewportBottom = viewportTop + (view ? view.height : window.innerHeight);
        const controlsTop = controls.getBoundingClientRect().top;
        const room = Math.floor(Math.min(controlsTop, viewportBottom) - viewportTop - 24);
        supportPanel.classList.toggle('support-short', room < 300);
        supportPanel.style.setProperty('--sw-room', Math.max(0, Math.min(640, room)) + 'px');
        supportPanel.style.setProperty('--sw-bottom', Math.max(12, Math.round(window.innerHeight - controlsTop + 12)) + 'px');
        supportPanel.style.setProperty('--sw-top', (viewportTop + 8) + 'px');
        supportPanel.style.setProperty('--sw-short-bottom', Math.max(8, window.innerHeight - viewportBottom + 8) + 'px');
    }
    let fitFrame = 0;
    const fitSoon = () => { if (!supportPanel.hidden && !fitFrame) fitFrame = requestAnimationFrame(() => { fitFrame = 0; fitPanel(); }); };
    ['resize', 'orientationchange', 'scroll'].forEach(name => window.addEventListener(name, fitSoon, { passive: true }));
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', fitSoon);
        window.visualViewport.addEventListener('scroll', fitSoon);
    }
    if (typeof ResizeObserver === 'function') new ResizeObserver(fitSoon).observe(controls);
    const nearEnd = () => supportBody.scrollHeight - supportBody.scrollTop - supportBody.clientHeight < 80;
    const scrollEnd = () => { supportBody.scrollTop = supportBody.scrollHeight; };
    function render() {
        const ready = support.mode === 'ready';
        const active = ready && support.active;
        const status = active ? support.status : null;
        const closed = status === 'closed';
        supportForm.hidden = !ready || closed;
        supportNew.hidden = !(active && closed);
        supportRetry.hidden = !(support.mode === 'off' && support.canRetry);
        supportHuman.hidden = !(ready && support.bot && (!active || status === 'bot'));
        supportEnd.hidden = !(active && !closed) || support.confirmEnd;
        supportConfirm.hidden = !(active && !closed && support.confirmEnd);
        supportEmail.hidden = !ready || support.signedIn || active;
        supportCategory.hidden = !ready || active;
        pick("[data-support-email-label]").hidden = supportEmail.hidden;
        supportSend.disabled = !ready || closed || support.sending || !supportInput.value.trim();
        supportInput.setAttribute('aria-busy', String(support.sending));
        supportPanel.querySelectorAll('.support-chip').forEach(chip => {
            chip.disabled = !ready || closed || support.sending;
        });
        supportChips.hidden = !(ready && support.bot && !active && supportChips.children.length);
        const showRating = active && closed && support.canRate;
        const ratingWasHidden = supportTeamRating.hidden;
        supportTeamRating.hidden = !showRating;
        supportRatingOptions.hidden = support.rated;
        supportRatingMessage.textContent = showRating ? (support.rated ? 'Thank you for rating the support team' + (support.score ? ` (${support.score} / 5).` : '.') : support.ratingNote) : '';
        if (showRating && ratingWasHidden) scrollEnd();
        let text;
        if (support.mode === 'loading') text = 'Checking support availability…';
        else if (support.mode === 'off') text = support.offMessage;
        else if (active) text = supportLabels[status] || 'Chat in progress.';
        else text = support.signedIn ? (support.bot ? 'Ask the assistant, or talk to the team.' : 'The support team will reply here.') : 'Enter your email so we can reply to your request.';
        supportMessage.textContent = support.note || (!active && support.offlineMessage) || text;
        supportPill.textContent = support.mode === 'off' ? 'Unavailable' : support.mode === 'loading' ? 'Checking…' : (active ? supportPills[status] : (support.bot ? 'Assistant' : 'Leave a message')) || 'Support';
        supportPanel.dataset.bot = String(support.bot);
        supportPanel.setAttribute('data-state', support.mode === 'ready' ? (status || 'new') : support.mode);
        fitSoon();
    }
    function setSupportMessage(message) { support.note = message || ''; render(); }
    // The first useful control for the state on screen (a closed chat has no message box, so "Start a new chat" gets the focus).
    function focusFirst() { const target = [supportInput, supportNew, supportRetry].find(item => item && !item.closest('[hidden]') && !item.hidden); if (target) target.focus(); }
    function clearUnread() { support.unread = 0; supportTrigger.removeAttribute('data-unread'); supportTrigger.setAttribute('aria-label', 'Open support bot'); }
    function markUnread() {
        support.unread += 1;
        supportTrigger.setAttribute('data-unread', String(Math.min(support.unread, 9)));
        supportTrigger.setAttribute('aria-label', 'Open support chat, ' + support.unread + ' new message' + (support.unread === 1 ? '' : 's'));
    }
    const stamp = iso => { const when = iso ? new Date(iso) : null; return when && !Number.isNaN(when.getTime()) ? when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''; };
    // Only same-site paths and https links become clickable; everything else stays plain text (never HTML).
    // A full stop or bracket that ends the sentence is not part of the link.
    function addText(parent, value) {
        String(value).split(/(\s+)/).forEach(part => {
            const tail = (/[.,;:!?)\]]+$/.exec(part) || [''])[0];
            const url = part.slice(0, part.length - tail.length);
            if (url && /^(https:\/\/[^\s<>"]+|\/[A-Za-z0-9][^\s<>"]*)$/.test(url)) {
                const a = el('a', '', url);
                a.href = url; a.rel = 'noopener noreferrer';
                if (url.startsWith('https:')) a.target = '_blank';
                parent.append(a, tail);
            } else parent.append(part);
        });
    }
    // 👍 / 👎 under a bot answer. One rating per answer: the server refuses a second one (409, which is fine here: it was rated in another tab).
    function ratingRow(m) {
        const rate = el('div', 'support-rate', '');
        rate.append(el('span', '', 'Was this helpful?'));
        [['👍', true, 'Helpful'], ['👎', false, 'Not helpful']].forEach(([label, value, name]) => {
            const b = el('button', '', label);
            b.type = 'button'; b.setAttribute('aria-label', name);
            b.addEventListener('click', async () => {
                rate.querySelectorAll('button').forEach(item => { item.disabled = true; });
                try {
                    const response = await fetch('/api/support/rate', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messageId: m.id, helpful: value }) });
                    if (!response.ok && response.status !== 409) throw new Error('rating failed');
                    rate.textContent = 'Thanks for the feedback.'; if (!value) { support.idle = 0; pollSupport(); }
                } catch {
                    rate.querySelectorAll('button').forEach(item => { item.disabled = false; });
                    setSupportMessage('Could not save your rating. Please try again.');
                }
            });
            rate.append(b);
        });
        return rate;
    }
    function addSupportBubble(m) {
        if (support.shown.has(m.id)) return;
        support.shown.add(m.id);
        if (m.id > 0) support.last = Math.max(support.last, m.id);
        const mine = m.from === 'student' || m.from === 'guest';
        if (mine) {
            const waiting = [...supportLog.querySelectorAll('.is-pending')].find(item => item.querySelector('p')?.textContent === String(m.text));
            if (waiting) waiting.remove();
        }
        if (supportPanel.hidden && m.id > 0 && !mine) markUnread();
        const stick = mine || nearEnd(); // someone who scrolled up to read is not pulled down by a new message
        const row = el('div', 'support-msg from-' + m.from);
        const text = el('p');
        // Lines that start with "• " in a bot message are the "Did you mean" answers: they become buttons below the text.
        const lines = String(m.text).split('\n');
        const picks = m.from === 'bot' ? lines.filter(line => line.startsWith('• ')).map(line => line.slice(2).trim()).filter(Boolean) : [];
        addText(text, picks.length ? lines.filter(line => !line.startsWith('• ')).join('\n') : m.text);
        if (m.from !== 'system') {
            const label = m.from === 'staff' || m.from === 'bot' ? (m.name || (m.from === 'bot' ? 'Assistant' : 'Support team')) : '';
            const who = el('small', 'support-who', [label, stamp(m.at)].filter(Boolean).join(' · '));
            if (who.textContent) row.append(who);
        }
        row.append(text);
        if (picks.length) { const list = el('div', 'support-chips support-suggest'); picks.forEach(label => list.append(chipButton(label))); row.append(list); }
        if (m.canRate) row.append(ratingRow(m));
        supportLog.append(row);
        if (stick) scrollEnd();
    }
    function addPending(text) {
        const row = el('div', 'support-msg from-student is-pending');
        row.append(el('small', 'support-who', 'Sending…'), el('p', '', text)); // textContent only: the message is never read as HTML
        supportLog.append(row);
        scrollEnd();
        return row;
    }
    function resetLog() {
        supportLog.textContent = '';
        support.shown.clear(); addSupportBubble({ id: -1, from: 'bot', name: support.bot ? 'Assistant' : 'ULLMS Support', text: support.greeting || 'Hi! How can we help?' }); supportBody.scrollTop = 0;
    }
    // Show the conversation the server sent (only called when something changed).
    function applyThread(data) {
        const conv = data.conversation;
        if (conv && conv.id === support.dismissed && conv.status === 'closed') { support.cid = conv.id; support.status = conv.status; support.rated = Boolean(conv.supportRating); return; } // the closed chat the person already left (a reopened one comes back)
        support.idle = data.messages && data.messages.length ? 0 : Math.min(support.idle + 1, 30);
        if (!conv) { // the chat vanished (an admin cleared it): start clean
            if (support.cid) { support.cid = 0; support.status = null; support.active = false; support.rated = false; support.canRate = false; resetLog(); support.note = 'That chat is no longer available. Write a message to start a new one.'; }
            render();
            return;
        }
        support.cid = conv.id; support.status = conv.status; support.active = true;
        (data.messages || []).forEach(addSupportBubble);
        support.rated = Boolean(conv.supportRating); support.score = Number(conv.supportRating) || 0;
        support.canRate = conv.status === 'closed' && Boolean(conv.canRateSupport || conv.supportRating);
        support.ratingConversationId = support.canRate ? conv.id : null;
        render();
    }
    // How long to wait before the next poll (pure, so a test can run it). `idle` = quiet polls in a row. 3 s while someone is in the chat,
    // 10 s while waiting, 30 s when quiet or no open chat; each wait gets a random spread of +-20 % so a hundred open panels never ask in the same
    // second. `random` is a number from 0 up to 1.
    function pollDelay(chatOpen, idle, random) {
        const base = !chatOpen ? 30000 : idle < 4 ? 3000 : idle < 12 ? 10000 : 30000;
        return Math.round(base * (0.8 + 0.4 * random));
    }
    // One poll at a time. A second call while one is running only remembers to run once more, so the timers can never multiply.
    async function pollSupport() {
        clearTimeout(support.timer);
        if (support.mode !== 'ready' || document.hidden) return; // no request and no timer while the tab is hidden (it calls this again when it comes back)
        const panelOpen = !supportPanel.hidden;
        const chatOpen = support.active && support.status !== 'closed';
        if (!panelOpen && (!chatOpen || support.bgIdle >= 20)) return; // a closed panel is only watched while a chat is running (for the new-message badge), and not for ever
        if (support.polling) { support.again = true; return; }
        support.polling = true;
        try {
            // The light poll: the server answers { unchanged: true } when nothing is new (one database query).
            const query = '/api/support/poll?after=' + support.last + '&cid=' + (support.cid || 0) + '&st=' + encodeURIComponent(support.status || '') + '&rated=' + (support.rated ? 1 : 0);
            const response = await fetch(query, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
            if (!response.ok) throw new Error('poll ' + response.status);
            const data = await response.json();
            const recovered = support.failures >= 3 && support.note === 'Connection interrupted. Retrying automatically…';
            if (recovered) support.note = '';
            support.failures = 0;
            if (data.unchanged) { support.idle = Math.min(support.idle + 1, 30); if (!panelOpen) support.bgIdle += 1; if (recovered) render(); } else { support.bgIdle = 0; applyThread(data); }
        } catch {
            support.failures += 1; // keep retrying, but tell the person once updates keep failing
            if (support.failures >= 3 && !supportPanel.hidden) setSupportMessage('Connection interrupted. Retrying automatically…');
        }
        support.polling = false;
        if (support.again) { support.again = false; pollSupport(); return; }
        support.timer = setTimeout(pollSupport, supportPanel.hidden ? Math.round(75000 * (0.8 + 0.4 * Math.random())) : pollDelay(support.active && support.status !== 'closed', support.idle, Math.random()));
    }
    function showOff(message, canRetry) { support.note = ''; support.mode = 'off'; support.offMessage = message; support.canRetry = canRetry; render(); }
    async function checkSupportStatus() {
        try {
            const response = await fetch('/api/support/status', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
            const payload = await response.json().catch(() => ({}));
            if (response.ok && payload.chatBlocked) {
                showOff(payload.chatBlockedUntil ? 'Your support chat access is paused by an administrator.' : 'Your support chat access has been blocked by an administrator.', false);
                return;
            }
            if (response.ok && payload.enabled !== true && payload.pausedUntil) { // a pause set by the admin ends by itself: say when, in the person's own clock
                const at = new Date(payload.pausedUntil);
                const time = Number.isNaN(at.getTime()) ? '' : at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
                showOff(time ? `Support chat is paused until about ${time}. Please come back then.` : 'Support chat is paused for a while. Please come back soon.', true);
                return;
            }
            if (!response.ok || payload.enabled !== true) throw new Error('unavailable');
            support.note = ''; support.mode = 'ready'; support.canRetry = false;
            support.signedIn = payload.signedIn === true;
            support.bot = payload.bot === true;
            support.greeting = support.bot ? (payload.greeting || 'Hello! How can we help?') : 'Hello! Welcome to ULLMS Support. Tell us what you need help with and the team will reply here.';
            support.offlineMessage = payload.supportOpen === false ? (payload.offlineMessage || 'Our support team is currently offline. Leave a message and we will respond during support hours.') : '';
            if (Array.isArray(payload.quick)) setChips(payload.quick);
            if (!supportLog.children.length || (!support.active && supportLog.children.length === 1 && support.shown.has(-1))) resetLog();
            render();
            pollSupport();
        } catch {
            showOff('Support chat is unavailable right now. Please try again later.', true);
        }
    }
    function autosize() {
        supportInput.style.height = 'auto'; supportInput.style.height = Math.min(supportInput.scrollHeight, 112) + 'px';
        supportSend.disabled = support.mode !== 'ready' || support.status === 'closed' && support.active || support.sending || !supportInput.value.trim();
        supportCount.hidden = supportInput.value.length < 800; supportCount.textContent = supportInput.value.length + ' / 1000';
    }
    async function sendText(raw) {
        const text = String(raw).trim();
        if (!text || support.sending || support.mode !== 'ready' || (support.active && support.status === 'closed')) return false;
        const email = supportEmail.value.trim();
        if (!support.signedIn && !support.active && !EMAIL_LOOKS_OK.test(email)) { setSupportMessage('Add your e-mail first, so the team can reply.'); supportEmail.focus(); return false; }
        support.sending = true;
        support.note = '';
        const pending = addPending(text);
        // A quick-question click must not discard a different draft in the composer.
        if (supportInput.value.trim() === text) { supportInput.value = ''; autosize(); }
        render();
        const failed = message => {
            pending.remove();
            if (!supportInput.value) { supportInput.value = text; autosize(); }
            setSupportMessage(message);
        };
        let sent = false;
        try {
            const response = await fetch('/api/support/message', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ text, email, category: supportCategory.value }) });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) { failed(data.error || 'Could not send. Please try again.'); if (data.needEmail) supportEmail.focus(); }
            else { sent = true; support.idle = 0; support.note = ''; try { if (email) sessionStorage.setItem('ullms-support-email', email); } catch { /* storage blocked */ } }
        } catch { failed('Could not send. Check your connection.'); }
        support.sending = false; render();
        if (sent) { pending.querySelector('.support-who').textContent = 'Sent'; await pollSupport(); }
        if (!supportPanel.hidden && (sent || !supportEmail.matches(':focus'))) supportInput.focus();
        return sent;
    }
    supportForm.addEventListener('submit', event => { event.preventDefault(); sendText(supportInput.value); });
    supportInput.addEventListener('input', autosize);
    supportInput.addEventListener('keydown', event => { // Enter sends, Shift+Enter makes a new line
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); sendText(supportInput.value); }
    });
    supportHuman.addEventListener('click', async () => {
        if (!support.active) { // a person can be asked for only once there is a message to hand over
            if (!supportInput.value.trim()) { setSupportMessage('Write what you need help with first, then press "Talk to the support team".'); supportInput.focus(); return; }
            supportHuman.disabled = true;
            const sent = await sendText(supportInput.value);
            if (!sent) { supportHuman.disabled = false; return; }
        }
        supportHuman.disabled = true;
        try {
            const response = await fetch('/api/support/handoff', { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json' } });
            const data = await response.json().catch(() => ({}));
            setSupportMessage(response.ok ? (data.message || 'Your request has been sent to the support team.') : (data.error || 'The team could not be notified. Please try again.'));
        } catch { setSupportMessage('The team could not be notified. Check your connection and try again.'); }
        supportHuman.disabled = false; support.idle = 0; pollSupport();
    });
    // "End chat" asks first; the safe answer ("Keep chatting") gets the focus so a stray Enter does not end the chat.
    supportEnd.addEventListener('click', () => { support.confirmEnd = true; render(); pick('[data-support-end-no]').focus(); });
    pick('[data-support-end-no]').addEventListener('click', () => { support.confirmEnd = false; render(); supportInput.focus(); });
    pick('[data-support-end-yes]').addEventListener('click', async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
            const response = await fetch('/api/support/close', { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json' } });
            if (!response.ok) { const data = await response.json().catch(() => ({})); setSupportMessage(data.error || 'The chat could not be ended. Please try again.'); }
        } catch { setSupportMessage('The chat could not be ended. Check your connection and try again.'); }
        button.disabled = false; support.confirmEnd = false; support.idle = 0; render();
        await pollSupport(); focusFirst();
    });
    // After a chat has ended the person can leave it behind and write a fresh one.
    supportNew.addEventListener('click', () => {
        support.dismissed = support.cid; support.active = false; support.note = '';
        try { sessionStorage.setItem('ullms-support-dismissed', String(support.cid)); } catch { /* storage blocked */ }
        resetLog(); render(); supportInput.focus();
    });
    supportRetry.addEventListener('click', () => { supportRetry.disabled = true; setSupportMessage('Reconnecting to support…'); checkSupportStatus().finally(() => { supportRetry.disabled = false; }); });
    // The five stars: the stars up to the one under the pointer (or the focused one) light up before the choice is made.
    const paintStars = upTo => supportRatingOptions.querySelectorAll('button').forEach(item => { const on = Number(item.dataset.supportRating) <= upTo; item.classList.toggle('is-on', on); item.textContent = on ? '★' : '☆'; });
    ['pointerover', 'focusin'].forEach(name => supportRatingOptions.addEventListener(name, event => { const b = event.target.closest('[data-support-rating]'); if (b && !b.disabled) paintStars(Number(b.dataset.supportRating)); }));
    ['pointerleave', 'focusout'].forEach(name => supportRatingOptions.addEventListener(name, () => paintStars(0)));
    supportRatingOptions.addEventListener('click', async event => {
        const button = event.target.closest('[data-support-rating]');
        if (!button || !support.ratingConversationId) return;
        const buttons = [...supportRatingOptions.querySelectorAll('button')];
        buttons.forEach(item => { item.disabled = true; });
        support.ratingNote = 'Saving your rating…'; render();
        try {
            const response = await fetch('/api/support/rate-support', {
                method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({ conversationId: support.ratingConversationId, score: Number(button.dataset.supportRating) })
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.error || 'Could not save your rating. Please try again.');
            support.rated = true; support.score = Number(button.dataset.supportRating); support.ratingNote = '';
        } catch (error) {
            support.ratingNote = error.message || 'Could not save your rating. Please try again.';
            buttons.forEach(item => { item.disabled = false; });
        }
        render();
    });
    // The display-settings panel and this one open in the same place, so only one can be open at a time (the 'ullms:panel-open' event).
    function closePanel() { supportTrigger.setAttribute('aria-expanded', 'false'); supportPanel.hidden = true; support.confirmEnd = false; pollSupport(); } // pollSupport keeps a light watch only while a chat is running
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { support.bgIdle = 0; pollSupport(); } });
    document.addEventListener('keydown', event => { // Escape first backs out of "End this chat?", then closes the panel
        if (event.key !== 'Escape' || supportPanel.hidden) return;
        if (support.confirmEnd) { support.confirmEnd = false; render(); supportEnd.focus(); } else supportClose.click();
    });
    window.addEventListener('ullms:panel-open', event => { if (event.detail !== 'support' && !supportPanel.hidden) closePanel(); });
    supportTrigger.addEventListener('click', () => {
        const open = supportTrigger.getAttribute('aria-expanded') !== 'true';
        supportTrigger.setAttribute('aria-expanded', String(open));
        supportPanel.hidden = !open;
        if (open) {
            window.dispatchEvent(new CustomEvent('ullms:panel-open', { detail: 'support' }));
            fitPanel(); clearUnread(); support.bgIdle = 0;
            checkSupportStatus().then(() => { if (!supportPanel.hidden) { fitPanel(); if (window.matchMedia('(pointer: fine)').matches) focusFirst(); } });
        } else closePanel();
    });
    supportClose.addEventListener('click', () => { closePanel(); supportTrigger.focus(); });
    // The person already pressed the button once to get here, so open the panel now.
    supportTrigger.removeAttribute('aria-busy');
    supportTrigger.click();
})();
