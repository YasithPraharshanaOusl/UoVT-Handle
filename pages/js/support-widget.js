/* Student and guest support chat panel.
   It is NOT part of the first page load: site-preferences.js loads this file (and support-widget.css) the first time the
   chat button is pressed, then this script builds the panel next to the button and opens it.
   The floating button itself is made by site-preferences.js so it is on the page at once. */
(function initializeSupportWidget() {
    const controls = document.querySelector('.site-preference-controls');
    const supportTrigger = controls && controls.querySelector('.support-bot-trigger');
    if (!controls || !supportTrigger || controls.querySelector('.support-panel')) return;
    supportTrigger.insertAdjacentHTML('afterend', `
        <section class="support-panel" id="supportPanel" aria-label="Support chat" hidden>
            <h2>Support</h2>
            <div class="support-log" data-support-log role="log" aria-live="polite"></div>
            <p class="support-state" data-support-message role="status" aria-live="polite">Checking support availability…</p>
            <div class="support-suggestions" data-support-suggestions role="group" aria-label="Suggested questions" hidden></div>
            <section class="support-team-rating" data-support-team-rating aria-label="Rate your support experience" hidden>
                <p>How was your experience with the support team?</p>
                <div class="support-team-rating-options" data-support-rating-options>
                    <button type="button" data-support-rating="1" aria-label="1 out of 5 stars">★</button>
                    <button type="button" data-support-rating="2" aria-label="2 out of 5 stars">★</button>
                    <button type="button" data-support-rating="3" aria-label="3 out of 5 stars">★</button>
                    <button type="button" data-support-rating="4" aria-label="4 out of 5 stars">★</button>
                    <button type="button" data-support-rating="5" aria-label="5 out of 5 stars">★</button>
                </div>
                <p class="support-team-rating-message" data-support-rating-message role="status"></p>
            </section>
            <input class="support-email" data-support-email type="email" maxlength="200" placeholder="Your e-mail (so we can reply)" aria-label="Your e-mail" autocomplete="email" hidden>
            <select class="support-email" data-support-category aria-label="Topic" hidden>
                <option value="other">Topic: other</option><option value="account">Account / login</option><option value="problem">Something is not working</option><option value="resources">Notes and resources</option>
            </select>
            <form class="support-form" data-support-form hidden>
                <textarea data-support-input rows="1" maxlength="1000" placeholder="Type your question…" aria-label="Your message" autocomplete="off" enterkeyhint="send"></textarea>
                <button class="floating-tool-button" type="submit" data-support-send>Send</button>
            </form>
            <div class="support-actions"><button class="floating-tool-button" type="button" data-support-human hidden>Talk to the support team</button>
            <button class="floating-tool-button support-end" type="button" data-support-end hidden>End chat</button>
            <button class="floating-tool-button" type="button" data-support-retry hidden>Retry connection</button>
            <button class="floating-tool-button support-panel-close" type="button" aria-label="Close support chat">Close</button></div>
        </section>`);
    supportTrigger.setAttribute('aria-controls', 'supportPanel');
    const supportPanel = controls.querySelector('.support-panel');
    const supportMessage = controls.querySelector('[data-support-message]');
    const supportClose = controls.querySelector('.support-panel-close');
    const supportLog = controls.querySelector('[data-support-log]');
    const supportForm = controls.querySelector('[data-support-form]');
    const supportInput = controls.querySelector('[data-support-input]');
    const supportEmail = controls.querySelector('[data-support-email]');
    const supportHuman = controls.querySelector('[data-support-human]');
    const supportCategory = controls.querySelector('[data-support-category]');
    const supportEnd = controls.querySelector('[data-support-end]');
    const supportRetry = controls.querySelector('[data-support-retry]');
    const supportSend = controls.querySelector('[data-support-send]');
    const supportTeamRating = controls.querySelector('[data-support-team-rating]');
    const supportRatingOptions = controls.querySelector('[data-support-rating-options]');
    const supportRatingMessage = controls.querySelector('[data-support-rating-message]');
    const supportSuggestions = controls.querySelector('[data-support-suggestions]');
    const support = { last: 0, timer: null, status: null, cid: 0, rated: false, signedIn: false, shown: new Set(), idle: 0, hadChat: false, failures: 0, enabled: false, bot: false, greeting: '', suggestions: [], noticeError: false };
    const supportLabels = {
        bot: 'Chatting with the assistant.', waiting_staff: 'Waiting for the support team. You can leave this page open.', open: 'The support team is on this chat.',
        waiting_student: 'The team replied. Your answer is welcome below.', escalated: 'Passed to an admin. We will reply here.', closed: 'This chat has ended.'
    };
    try { const saved = sessionStorage.getItem('ullms-support-email'); if (saved) supportEmail.value = saved; } catch { /* storage blocked */ }

    function setSupportMessage(message) { supportMessage.textContent = message; }
    function showSupportError(message) { support.noticeError = true; setSupportMessage(message); }
    function refreshSupportMessage() { if (!support.noticeError) return; support.noticeError = false; setSupportMessage(normalSupportMessage()); }
    function renderSuggestions() {
        const show = support.bot && !support.cid && !support.hadChat && support.suggestions.length > 0;
        supportSuggestions.hidden = !show;
        supportSuggestions.textContent = '';
        if (!show) return;
        support.suggestions.forEach(text => {
            const chip = document.createElement('button');
            chip.type = 'button'; chip.className = 'support-suggestion'; chip.textContent = text;
            chip.addEventListener('click', () => { supportInput.value = text; if (typeof supportForm.requestSubmit === 'function') supportForm.requestSubmit(); else supportSend.click(); });
            supportSuggestions.append(chip);
        });
    }

    function normalSupportMessage() {
        if (support.status === 'closed' || (support.hadChat && !support.status)) return 'This chat has ended. Write a message to start a new one.';
        if (support.status) return supportLabels[support.status] || 'Chat in progress.';
        return support.signedIn ? (support.bot ? 'Ask the assistant, or talk to the team.' : 'The support team will reply here.') : 'Not signed in? Leave your e-mail and the team will reply here.';
    }

    function addSupportBubble(m) {
        if (support.shown.has(m.id)) return;
        support.shown.add(m.id);
        support.last = Math.max(support.last, m.id);
        const row = document.createElement('div');
        row.className = 'support-msg from-' + m.from;
        if (m.id === -1) row.setAttribute('data-support-greeting', '');
        const text = document.createElement('p');
        // Only same-site paths and https links become clickable; everything else stays plain text (never HTML).
        String(m.text).split(/(\s+)/).forEach(part => {
            if (/^(https:\/\/[^\s<>"]+|\/[A-Za-z0-9][^\s<>"]*)$/.test(part)) {
                const a = document.createElement('a');
                a.href = part; a.textContent = part; a.rel = 'noopener noreferrer';
                if (part.startsWith('https:')) a.target = '_blank';
                text.append(a);
            } else text.append(document.createTextNode(part));
        });
        if (m.from === 'staff' || m.from === 'bot') {
            const who = document.createElement('small');
            who.className = 'support-who';
            const when = m.at ? new Date(m.at) : null;
            who.textContent = (m.name || (m.from === 'bot' ? 'Assistant' : 'Support team')) + (when && !Number.isNaN(when.getTime()) ? ' · ' + when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
            row.append(who);
        }
        row.append(text);
        if (m.canRate) {
            const rate = document.createElement('div');
            rate.className = 'support-rate';
            [['👍', true], ['👎', false]].forEach(([label, value]) => {
                const b = document.createElement('button');
                b.type = 'button'; b.textContent = label; b.setAttribute('aria-label', value ? 'Helpful' : 'Not helpful');
                b.addEventListener('click', async () => {
                    rate.querySelectorAll('button').forEach(item => { item.disabled = true; });
                    try {
                        const response = await fetch('/api/support/rate', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messageId: m.id, helpful: value }) });
                        if (!response.ok) throw new Error('rating failed');
                        rate.textContent = 'Thanks for the feedback.';
                    } catch {
                        rate.querySelectorAll('button').forEach(item => { item.disabled = false; });
                        showSupportError('Could not save your rating. Please try again.');
                    }
                });
                rate.append(b);
            });
            row.append(rate);
        }
        supportLog.append(row);
        supportLog.scrollTop = supportLog.scrollHeight;
    }

    function removeGreeting() {
        const greeting = supportLog.querySelector('[data-support-greeting]');
        if (greeting) greeting.remove();
        support.shown.delete(-1);
    }

    function addGreeting() {
        if (!supportLog.children.length) addSupportBubble({ id: -1, from: 'bot', text: support.greeting || 'Hi! How can we help?' });
    }

    function clearThread() {
        supportLog.textContent = ''; support.shown = new Set(); support.last = 0; support.status = null;
        support.cid = 0; support.idle = 0; support.rated = false; support.ratingConversationId = null;
        supportTeamRating.hidden = true; supportRatingOptions.hidden = false; supportRatingMessage.textContent = '';
    }

    function resetToFreshChat() {
        clearThread();
        support.hadChat = false;
        supportForm.hidden = !support.enabled; supportHuman.hidden = true; supportEnd.hidden = true;
        supportEmail.hidden = support.signedIn; supportCategory.hidden = false;
        addGreeting(); renderSuggestions(); setSupportMessage(normalSupportMessage());
    }

    // Show the conversation the server sent (only called when something changed).
    function applyThread(data) {
        const conversation = data.conversation || null;
        const nextId = conversation ? Number(conversation.id) : 0;
        if (!conversation && (support.cid || support.hadChat)) resetToFreshChat();
        else if (nextId && support.cid && nextId !== support.cid) clearThread();
        if (conversation) removeGreeting();
        else if (!supportLog.children.length) addGreeting();
        (data.messages || []).forEach(addSupportBubble);
        support.idle = data.messages && data.messages.length ? 0 : Math.min(support.idle + 1, 30);
        support.status = conversation ? conversation.status : null;
        support.cid = nextId;
        const closed = support.status === 'closed';
        const started = Boolean(conversation);
        const active = started && !closed;
        supportForm.hidden = !support.enabled;
        supportHuman.hidden = support.status !== 'bot';
        supportEnd.hidden = !started || closed;
        supportEmail.hidden = support.signedIn || active;
        supportCategory.hidden = active;
        const rating = conversation?.supportRating;
        support.rated = Boolean(rating);
        const showRating = closed && (conversation.canRateSupport || rating);
        supportTeamRating.hidden = !showRating;
        support.ratingConversationId = showRating ? conversation.id : null;
        supportRatingOptions.hidden = Boolean(rating);
        supportRatingMessage.textContent = rating ? 'Thank you for rating the support team.' : '';
        if (started) support.hadChat = true;
        support.noticeError = false;
        renderSuggestions();
        setSupportMessage(normalSupportMessage());
    }

    // How long to wait before the next poll (pure, so a test can run it). `idle` = quiet polls in a row.
    // 3 s while someone is in the chat, 10 s while waiting, 30 s when quiet or no open chat; each wait gets a random spread of +-20 %
    // so a hundred open panels never ask in the same second. `random` is a number from 0 up to 1.
    function pollDelay(chatOpen, idle, random) {
        const base = !chatOpen ? 30000 : idle < 4 ? 3000 : idle < 12 ? 10000 : 30000;
        return Math.round(base * (0.8 + 0.4 * random));
    }

    async function pollSupport() {
        clearTimeout(support.timer);
        if (supportPanel.hidden || document.hidden) return; // closed panel or hidden tab: no requests and no timer (the tab calls this again when it comes back)
        {
            try {
                // The light poll: the server answers { unchanged: true } when nothing is new (one database query).
                const query = '/api/support/poll?after=' + support.last + '&cid=' + (support.cid || 0) + '&st=' + encodeURIComponent(support.status || '') + '&rated=' + (support.rated ? 1 : 0);
                const response = await fetch(query, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
                if (response.ok) {
                    const wasFailing = (support.failures || 0) >= 3;
                    support.failures = 0;
                    const data = await response.json();
                    if (data.unchanged) {
                        support.idle = Math.min(support.idle + 1, 30);
                        if (!support.cid && !support.hadChat && !supportLog.children.length) addGreeting();
                        if (wasFailing) { support.noticeError = false; setSupportMessage(normalSupportMessage()); }
                        else refreshSupportMessage();
                    } else applyThread(data);
                }
                else throw new Error('poll ' + response.status);
            } catch {
                // Keep retrying, but tell the person once updates keep failing.
                support.failures = (support.failures || 0) + 1;
                if (support.failures >= 3) setSupportMessage('Connection interrupted. Retrying automatically…');
            }
        }
        support.timer = setTimeout(pollSupport, pollDelay(Boolean(support.cid) && support.status !== 'closed', support.idle, Math.random()));
    }

    // A pause set by the admin ends by itself: say when (in the person's own clock) instead of a vague "unavailable".
    function showSupportPaused(untilIso) {
        const at = new Date(untilIso);
        const time = Number.isNaN(at.getTime()) ? '' : at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        support.enabled = false; support.noticeError = false; supportForm.hidden = true; supportSuggestions.hidden = true; supportRetry.hidden = false;
        setSupportMessage(time ? `Support chat is paused until about ${time}. Please come back then.` : 'Support chat is paused for a while. Please come back soon.');
    }

    async function checkSupportStatus() {
        try {
            const response = await fetch('/api/support/status', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
            const payload = await response.json().catch(() => ({}));
            if (response.ok && payload.chatBlocked) {
                support.enabled = false; support.noticeError = false; supportForm.hidden = true; supportSuggestions.hidden = true; supportRetry.hidden = true;
                setSupportMessage(payload.chatBlockedUntil
                    ? 'Your support chat access is paused by an administrator.'
                    : 'Your support chat access has been blocked by an administrator.');
                return;
            }
            if (response.ok && payload.enabled !== true && payload.pausedUntil) { showSupportPaused(payload.pausedUntil); return; }
            if (!response.ok || payload.enabled !== true) throw new Error('unavailable');
            support.enabled = true; support.noticeError = false; support.bot = payload.bot === true;
            support.greeting = payload.greeting || support.greeting; support.signedIn = payload.signedIn === true;
            support.suggestions = Array.isArray(payload.suggestions) ? payload.suggestions.filter(item => typeof item === 'string' && item.trim()).slice(0, 4) : [];
            supportRetry.hidden = true; support.failures = 0;
            // Reopening the panel of an existing chat must not wipe out its state (closed/active, rating, guest fields).
            if (!support.cid && !support.hadChat) {
                supportForm.hidden = false; supportEmail.hidden = support.signedIn; supportCategory.hidden = false;
                supportHuman.hidden = true; supportEnd.hidden = true; supportTeamRating.hidden = true;
            } else {
                const openChat = Boolean(support.cid) && support.status !== 'closed';
                supportForm.hidden = !support.enabled; supportEmail.hidden = support.signedIn || openChat; supportCategory.hidden = openChat;
            }
            renderSuggestions(); setSupportMessage(normalSupportMessage()); pollSupport();
        } catch {
            support.enabled = false; supportForm.hidden = true; supportSuggestions.hidden = true; supportRetry.hidden = false;
            setSupportMessage('Support chat is unavailable right now. Please try again later.');
        }
    }

    supportRetry.addEventListener('click', () => {
        supportRetry.disabled = true;
        setSupportMessage('Reconnecting to support…');
        checkSupportStatus().finally(() => { supportRetry.disabled = false; });
    });

    supportForm.addEventListener('submit', async event => {
        event.preventDefault();
        const text = supportInput.value.trim();
        if (!text) return;
        supportInput.disabled = true; supportSend.disabled = true;
        try {
            const response = await fetch('/api/support/message', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ text, email: supportEmail.value.trim(), category: supportCategory.value }) });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) { showSupportError(data.error || 'Could not send. Please try again.'); if (data.needEmail) supportEmail.focus(); return; }
            supportInput.value = '';
            support.idle = 0;
            support.failures = 0;
            support.noticeError = false;
            try { if (supportEmail.value) sessionStorage.setItem('ullms-support-email', supportEmail.value.trim()); } catch { /* storage blocked */ }
            pollSupport();
        } catch { showSupportError('Could not send. Check your connection.'); }
        finally { supportInput.disabled = false; supportSend.disabled = false; supportInput.focus(); }
    });
    supportInput.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            if (typeof supportForm.requestSubmit === 'function') supportForm.requestSubmit(); else supportSend.click();
        }
    });
    supportHuman.addEventListener('click', async () => {
        supportHuman.disabled = true;
        try {
            const response = await fetch('/api/support/handoff', { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json' } });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                showSupportError(data.error || 'The team could not be notified. Please try again.');
            } else {
                support.noticeError = false;
                setSupportMessage(data.message || 'Your request has been sent to the support team.');
            }
        } catch { showSupportError('The team could not be notified. Check your connection and try again.'); }
        supportHuman.disabled = false;
        pollSupport();
    });
    supportEnd.addEventListener('click', async () => {
        if (!window.confirm('End this chat? You can start a new one any time.')) return;
        supportEnd.disabled = true;
        try {
            const response = await fetch('/api/support/close', { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json' } });
            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                showSupportError(data.error || 'The chat could not be ended. Please try again.');
            }
        } catch { showSupportError('The chat could not be ended. Check your connection and try again.'); }
        supportEnd.disabled = false;
        support.idle = 0;
        pollSupport();
    });
    supportRatingOptions.addEventListener('click', async event => {
        const button = event.target.closest('[data-support-rating]');
        if (!button || !support.ratingConversationId) return;
        const buttons = [...supportRatingOptions.querySelectorAll('button')];
        buttons.forEach(item => { item.disabled = true; });
        supportRatingMessage.textContent = 'Saving your rating…';
        try {
            const response = await fetch('/api/support/rate-support', {
                method: 'POST', credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({ conversationId: support.ratingConversationId, score: Number(button.dataset.supportRating) })
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.error || 'Could not save your rating. Please try again.');
            supportRatingOptions.hidden = true;
            supportRatingMessage.textContent = 'Thank you for rating the support team.';
        } catch (error) {
            supportRatingMessage.textContent = error.message || 'Could not save your rating. Please try again.';
            showSupportError(error.message || 'Could not save your rating. Please try again.');
            buttons.forEach(item => { item.disabled = false; });
        }
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !supportPanel.hidden) pollSupport(); });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !supportPanel.hidden) { supportClose.click(); }
    });

    supportTrigger.addEventListener('click', () => {
        const open = supportTrigger.getAttribute('aria-expanded') !== 'true';
        supportTrigger.setAttribute('aria-expanded', String(open));
        supportPanel.hidden = !open;
        if (open) checkSupportStatus().then(() => { if (!supportForm.hidden) supportInput.focus(); });
    });
    supportClose.addEventListener('click', () => {
        supportTrigger.setAttribute('aria-expanded', 'false');
        supportPanel.hidden = true;
        supportTrigger.focus();
    });

    // The person already pressed the button once to get here, so open the panel now.
    supportTrigger.removeAttribute('aria-busy');
    supportTrigger.click();
})();
