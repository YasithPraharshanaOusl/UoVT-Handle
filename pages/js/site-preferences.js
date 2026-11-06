(async function initializeSitePreferences() {
    const translationDisabledOnPage = window.location.pathname === '/team/admin/translator';
    let languages = [{ code: 'en', name: 'English' }];
    let locales = ['en'];
    const storage = {
        locale: 'uovt-language',
        theme: 'uovt-theme',
        size: 'uovt-text-size'
    };
    const originalText = new WeakMap();
    const originalAttributes = new WeakMap();
    const style = document.documentElement;
    const controls = document.createElement('div');
    controls.className = 'site-preference-controls';
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', 'Display settings');
    controls.innerHTML = `
        <button class="floating-tool-button support-bot-trigger" type="button" aria-label="Open support bot" aria-expanded="false" aria-controls="supportPanel">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 9h10M7 13h6"></path><path d="M5 19.5 6.5 16H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-7.5L5 19.5Z"></path></svg>
        </button>
        <section class="support-panel" id="supportPanel" aria-label="Support chat" hidden>
            <h2>Support</h2>
            <div class="support-log" data-support-log role="log" aria-live="polite"></div>
            <p class="support-state" data-support-message>Checking support availability…</p>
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
                <input type="text" data-support-input maxlength="1000" placeholder="Type your question…" aria-label="Your message" autocomplete="off" enterkeyhint="send">
                <button class="floating-tool-button" type="submit" data-support-send>Send</button>
            </form>
            <div class="support-actions"><button class="floating-tool-button" type="button" data-support-human hidden>Talk to the support team</button>
            <button class="floating-tool-button support-end" type="button" data-support-end hidden>End chat</button>
            <button class="floating-tool-button" type="button" data-support-retry hidden>Retry connection</button>
            <button class="floating-tool-button support-panel-close" type="button">Close</button></div>
        </section>
        <button class="floating-tool-button site-preference-trigger" type="button" aria-label="Display settings" aria-expanded="false" aria-controls="sitePreferencePanel">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z"></path>
                <path d="m19.4 15 .1.1a1.8 1.8 0 0 1-2.5 2.5l-.1-.1a1.8 1.8 0 0 0-3 .9v.2a1.8 1.8 0 0 1-3.6 0v-.2a1.8 1.8 0 0 0-3-.9l-.1.1a1.8 1.8 0 0 1-2.5-2.5l.1-.1a1.8 1.8 0 0 0-.9-3H3.7a1.8 1.8 0 0 1 0-3.6h.2a1.8 1.8 0 0 0 .9-3l-.1-.1a1.8 1.8 0 0 1 2.5-2.5l.1.1a1.8 1.8 0 0 0 3-.9v-.2a1.8 1.8 0 0 1 3.6 0v.2a1.8 1.8 0 0 0 3 .9l.1-.1a1.8 1.8 0 0 1 2.5 2.5l-.1.1a1.8 1.8 0 0 0 .9 3h.2a1.8 1.8 0 0 1 0 3.6h-.2a1.8 1.8 0 0 0-.9 3Z"></path>
            </svg>
        </button>
        <button class="floating-tool-button scroll-top-trigger" type="button" aria-label="Scroll to top" hidden>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 11 6-6 6 6"></path><path d="M12 5v14"></path></svg>
        </button>
        <section class="site-preference-panel" id="sitePreferencePanel" aria-label="Display preferences" hidden>
            <p class="site-preference-title">Display preferences</p>
            <label class="site-language-control">
                <span>Language</span>
                <select class="site-language-select" aria-label="Choose language"></select>
                <span class="site-language-error" data-language-message role="status" hidden></span>
            </label>
            <label class="site-language-control">
                <span>Theme</span>
                <select class="site-theme-select" aria-label="Choose theme">
                    <option value="auto">Auto (time of day)</option>
                    <option value="light">Light</option>
                    <option value="ocean">Ocean (blue)</option>
                    <option value="forest">Forest (green)</option>
                    <option value="sunset">Sunset (orange)</option>
                    <option value="rose">Rose (soft pink)</option>
                    <option value="lavender">Lavender (soft purple)</option>
                    <option value="eyecare">Eye care (warm, low blue light)</option>
                    <option value="sepia">Sepia (paper)</option>
                    <option value="dark">Dark</option>
                    <option value="night">Night (dark + warm)</option>
                </select>
            </label>
            <label class="site-language-control">
                <span>Text size</span>
                <select class="site-size-select" aria-label="Choose text size">
                    <option value="normal">Normal</option>
                    <option value="large">Large</option>
                    <option value="xlarge">Extra large</option>
                </select>
            </label>
        </section>`;
    const trigger = controls.querySelector('.site-preference-trigger');
    const supportTrigger = controls.querySelector('.support-bot-trigger');
    const supportPanel = controls.querySelector('.support-panel');
    const supportMessage = controls.querySelector('[data-support-message]');
    const supportClose = controls.querySelector('.support-panel-close');
    const scrollTop = controls.querySelector('.scroll-top-trigger');
    const panel = controls.querySelector('.site-preference-panel');
    const language = controls.querySelector('.site-language-select');
    const languageMessage = controls.querySelector('[data-language-message]');
    const themeSelect = controls.querySelector('.site-theme-select');
    const sizeSelect = controls.querySelector('.site-size-select');
    let languageListUnavailable = false;
    try {
        const response = await fetch('/api/site-languages', { headers: { Accept: 'application/json' } });
        if (!response.ok) throw new Error('Enabled site languages could not be loaded.');
        const payload = await response.json();
        if (!Array.isArray(payload.languages) || !payload.languages.some(item => item.code === 'en')) {
            throw new Error('The site language list is invalid.');
        }
        languages = payload.languages;
        locales = languages.map(item => item.code);
    } catch (error) {
        console.error('Site language list error:', error);
        languageListUnavailable = true;
        languageMessage.textContent = 'Additional languages are temporarily unavailable. The site remains in English.';
        languageMessage.hidden = false;
        language.setAttribute('aria-invalid', 'true');
    }
    languages.forEach(item => language.add(new Option(item.name, item.code)));
    document.body.append(controls);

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
    const support = { last: 0, timer: null, status: null, signedIn: false, shown: new Set(), idle: 0, hadChat: false };
    const supportLabels = {
        bot: 'Chatting with the assistant.', waiting_staff: 'Waiting for the support team. You can leave this page open.', open: 'The support team is on this chat.',
        waiting_student: 'The team replied. Your answer is welcome below.', escalated: 'Passed to an admin. We will reply here.', closed: 'This chat has ended.'
    };
    try { const saved = sessionStorage.getItem('uovt-support-email'); if (saved) supportEmail.value = saved; } catch { /* storage blocked */ }

    function setSupportMessage(message) { supportMessage.textContent = message; }

    function addSupportBubble(m) {
        if (support.shown.has(m.id)) return;
        support.shown.add(m.id);
        support.last = Math.max(support.last, m.id);
        const row = document.createElement('div');
        row.className = 'support-msg from-' + m.from;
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
                        setSupportMessage('Could not save your rating. Please try again.');
                    }
                });
                rate.append(b);
            });
            row.append(rate);
        }
        supportLog.append(row);
        supportLog.scrollTop = supportLog.scrollHeight;
    }

    async function pollSupport() {
        clearTimeout(support.timer);
        if (supportPanel.hidden) return; // closed panel: no requests at all
        if (!document.hidden) {
            try {
                const response = await fetch('/api/support/thread?after=' + support.last, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
                if (response.ok) {
                    support.failures = 0;
                    const data = await response.json();
                    (data.messages || []).forEach(addSupportBubble);
                    support.idle = data.messages && data.messages.length ? 0 : Math.min(support.idle + 1, 6);
                    support.status = data.conversation ? data.conversation.status : null;
                    const closed = support.status === 'closed';
                    supportForm.hidden = closed;
                    supportHuman.hidden = !(support.status === 'bot');
                    supportEnd.hidden = !data.conversation || closed;
                    const started = Boolean(data.conversation);
                    supportEmail.hidden = support.signedIn || started;
                    supportCategory.hidden = started;
                    const rating = data.conversation?.supportRating;
                    const showRating = closed && (data.conversation.canRateSupport || rating);
                    supportTeamRating.hidden = !showRating;
                    support.ratingConversationId = showRating ? data.conversation.id : null;
                    supportRatingOptions.hidden = Boolean(rating);
                    supportRatingMessage.textContent = rating ? 'Thank you for rating the support team.' : '';
                    if (started) { support.hadChat = true; setSupportMessage(supportLabels[support.status] || 'Chat in progress.'); }
                    else if (support.hadChat) { support.hadChat = false; setSupportMessage('This chat has ended. Write a message to start a new one.'); }
                }
                else throw new Error('poll ' + response.status);
            } catch {
                // Keep retrying, but tell the person once updates keep failing.
                support.failures = (support.failures || 0) + 1;
                if (support.failures >= 3) setSupportMessage('Connection interrupted. Retrying automatically…');
            }
        }
        // 4 s while something is happening, backing off to 20 s when quiet; stops completely when the tab is hidden or the panel closed.
        support.timer = setTimeout(pollSupport, document.hidden ? 20000 : 4000 + support.idle * 2700);
    }

    async function checkSupportStatus() {
        try {
            const response = await fetch('/api/support/status', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok || payload.enabled !== true) throw new Error('unavailable');
            supportRetry.hidden = true;
            support.signedIn = payload.signedIn === true;
            supportForm.hidden = false;
            supportEmail.hidden = support.signedIn;
            supportCategory.hidden = false;
            if (!supportLog.children.length) addSupportBubble({ id: -1, from: 'bot', text: payload.greeting || 'Hi! How can we help?' });
            setSupportMessage(support.signedIn ? (payload.bot ? 'Ask the assistant, or talk to the team.' : 'The support team will reply here.') : 'Not signed in? Leave your e-mail and the team will reply here.');
            pollSupport();
        } catch {
            supportForm.hidden = true;
            supportRetry.hidden = false;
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
            if (!response.ok) { setSupportMessage(data.error || 'Could not send. Please try again.'); if (data.needEmail) supportEmail.focus(); return; }
            supportInput.value = '';
            support.idle = 0;
            try { if (supportEmail.value) sessionStorage.setItem('uovt-support-email', supportEmail.value.trim()); } catch { /* storage blocked */ }
            pollSupport();
        } catch { setSupportMessage('Could not send. Check your connection.'); }
        finally { supportInput.disabled = false; supportSend.disabled = false; supportInput.focus(); }
    });
    supportHuman.addEventListener('click', async () => {
        supportHuman.disabled = true;
        try {
            const response = await fetch('/api/support/handoff', { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json' } });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                setSupportMessage(data.error || 'The team could not be notified. Please try again.');
            } else {
                setSupportMessage(data.message || 'Your request has been sent to the support team.');
            }
        } catch { setSupportMessage('The team could not be notified. Check your connection and try again.'); }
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
                setSupportMessage(data.error || 'The chat could not be ended. Please try again.');
            }
        } catch { setSupportMessage('The chat could not be ended. Check your connection and try again.'); }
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
    window.addEventListener('scroll', () => {
        scrollTop.hidden = window.scrollY < 320;
    }, { passive: true });
    scrollTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

    let activeTranslations = {};
    let observer;
    let languageRequest = 0;

    function currentText(node) {
        if (!originalText.has(node)) originalText.set(node, node.nodeValue);
        const source = originalText.get(node);
        const trimmed = source.trim();
        if (!trimmed) return;
        const translated = activeTranslations[trimmed];
        const value = translated ? source.replace(trimmed, translated) : source;
        if (node.nodeValue !== value) node.nodeValue = value;
    }

    function translateAttribute(element, attribute) {
        if (!originalAttributes.has(element)) originalAttributes.set(element, {});
        const attributes = originalAttributes.get(element);
        if (!(attribute in attributes)) attributes[attribute] = element.getAttribute(attribute);
        const source = attributes[attribute];
        if (!source) return;
        const translated = activeTranslations[source.trim()];
        const value = translated ? source.replace(source.trim(), translated) : source;
        if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value);
    }

    function translateNode(node) {
        if (node.nodeType === Node.TEXT_NODE) {
            currentText(node);
            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        const element = node;
        if (element.closest('script, style, textarea, [data-no-translate]')) return;
        ['placeholder', 'title', 'aria-label'].forEach(attribute => {
            if (element.hasAttribute(attribute)) translateAttribute(element, attribute);
        });
        if (element.matches('input[type="submit"], input[type="button"]') && element.hasAttribute('value')) {
            translateAttribute(element, 'value');
        }
        element.childNodes.forEach(translateNode);
    }

    const THEMES = ['auto', 'light', 'ocean', 'forest', 'sunset', 'rose', 'lavender', 'eyecare', 'sepia', 'dark', 'night'];
    const SIZES = ['normal', 'large', 'xlarge'];

    // Maps the chosen theme to the two attributes the CSS understands:
    //   data-theme = light | dark   (existing dark mode rules)
    //   data-tone  = none | warm | sepia | rose | lavender   (warm = low blue light overlay; rose/lavender = colour themes)
    function renderTheme(theme) {
        if (!THEMES.includes(theme)) theme = 'auto';
        let resolved = theme;
        if (theme === 'auto') {
            const hour = new Date().getHours();
            resolved = hour >= 19 || hour < 6 ? 'night' : hour >= 17 ? 'eyecare' : 'light';
        }
        style.dataset.theme = resolved === 'dark' || resolved === 'night' ? 'dark' : 'light';
        style.dataset.tone = resolved === 'eyecare' || resolved === 'night' ? 'warm'
            : resolved === 'sepia' ? 'sepia'
            : resolved === 'rose' || resolved === 'lavender' ? resolved : 'none';
        themeSelect.value = theme;
    }

    function renderSize(size) {
        if (!SIZES.includes(size)) size = 'normal';
        style.dataset.textSize = size;
        sizeSelect.value = size;
    }

    // Storage is optional: private modes and blocked-storage settings make it throw, and the page must work without it.
    function getPreference(key, fallback) { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } }
    function setPreference(key, value) { try { localStorage.setItem(key, value); } catch { /* not saved, still applied */ } }

    async function renderLanguage(locale) {
        if (!locales.includes(locale)) locale = 'en';
        const requestId = ++languageRequest;
        language.value = locale;
        setPreference(storage.locale, locale);
        if (translationDisabledOnPage) {
            document.documentElement.lang = 'en';
            activeTranslations = {};
            if (observer) observer.disconnect();
            return;
        }
        document.documentElement.lang = locale;
        try {
            const response = await fetch('/api/translations?locale=' + encodeURIComponent(locale), {
                headers: { Accept: 'application/json' }
            });
            if (!response.ok) throw new Error('Language translations could not be loaded.');
            const payload = await response.json();
            if (requestId !== languageRequest) return;
            if (typeof payload.locale === 'string' && locales.includes(payload.locale)) {
                locale = payload.locale;
                language.value = locale;
                setPreference(storage.locale, locale);
                document.documentElement.lang = locale;
            }
            activeTranslations = payload.translations || {};
            language.removeAttribute('aria-invalid');
            if (!languageListUnavailable) languageMessage.hidden = true;
            if (observer) observer.disconnect();
            translateNode(document.body);
            observer = new MutationObserver(records => records.forEach(record => {
                record.addedNodes.forEach(translateNode);
                if (record.type === 'characterData') currentText(record.target);
                if (record.type === 'attributes') translateAttribute(record.target, record.attributeName);
            }));
            observer.observe(document.body, {
                childList: true,
                subtree: true,
                characterData: true,
                attributes: true,
                attributeFilter: ['placeholder', 'title', 'aria-label', 'value']
            });
        } catch (error) {
            if (requestId !== languageRequest) return;
            console.error('Language preference error:', error);
            languageMessage.textContent = 'Translations for the selected language could not be loaded.';
            languageMessage.hidden = false;
            language.setAttribute('aria-invalid', 'true');
            if (locale !== 'en') {
                await renderLanguage('en');
                languageMessage.textContent = 'The selected language could not be loaded. The site has switched to English.';
                languageMessage.hidden = false;
            }
        }
    }

    language.addEventListener('change', () => renderLanguage(language.value));
    themeSelect.addEventListener('change', () => {
        setPreference(storage.theme, themeSelect.value);
        renderTheme(themeSelect.value);
    });
    sizeSelect.addEventListener('change', () => {
        setPreference(storage.size, sizeSelect.value);
        renderSize(sizeSelect.value);
    });
    trigger.addEventListener('click', () => {
        const open = trigger.getAttribute('aria-expanded') !== 'true';
        trigger.setAttribute('aria-expanded', String(open));
        panel.hidden = !open;
        controls.classList.toggle('is-open', open);
    });
    document.addEventListener('pointerdown', event => {
        if (!controls.contains(event.target) && !panel.hidden) {
            panel.hidden = true;
            trigger.setAttribute('aria-expanded', 'false');
            controls.classList.remove('is-open');
        }
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !panel.hidden) {
            panel.hidden = true;
            trigger.setAttribute('aria-expanded', 'false');
            controls.classList.remove('is-open');
            trigger.focus();
        }
    });

    renderTheme(getPreference(storage.theme, 'auto'));
    renderSize(getPreference(storage.size, 'normal'));
    await renderLanguage(getPreference(storage.locale, 'en'));
})();
