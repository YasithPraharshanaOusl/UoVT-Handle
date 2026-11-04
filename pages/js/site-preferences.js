(async function initializeSitePreferences() {
    const locales = ['combined', 'sinhala', 'english'];
    const localeLabels = {
        combined: 'සිංහල + English',
        sinhala: 'සිංහල',
        english: 'English'
    };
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
        <section class="support-panel" id="supportPanel" aria-label="Support bot" hidden>
            <h2>Support bot</h2>
            <p data-support-message>Checking support availability…</p>
            <button class="floating-tool-button support-panel-close" type="button">Close</button>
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
                <span>Language / භාෂාව</span>
                <select aria-label="Choose language"></select>
            </label>
            <label class="site-language-control">
                <span>Theme / තේමාව</span>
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
                <span>Text size / අකුරු ප්‍රමාණය</span>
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
    const language = controls.querySelector('select');
    const themeSelect = controls.querySelector('.site-theme-select');
    const sizeSelect = controls.querySelector('.site-size-select');
    locales.forEach(locale => language.add(new Option(localeLabels[locale], locale)));
    document.body.append(controls);

    function setSupportMessage(message) {
        supportMessage.textContent = message;
    }

    async function checkSupportStatus() {
        try {
            const response = await fetch('/api/support-status', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok || payload.enabled !== true) throw new Error('unavailable');
            setSupportMessage('Support bot is available. Ask a question about using the student portal or finding resources.');
        } catch {
            setSupportMessage('Contact bot service unavailable. Please try again later.');
        }
    }

    supportTrigger.addEventListener('click', () => {
        const open = supportTrigger.getAttribute('aria-expanded') !== 'true';
        supportTrigger.setAttribute('aria-expanded', String(open));
        supportPanel.hidden = !open;
        if (open) checkSupportStatus();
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
        if (element.closest('script, style, textarea, [data-no-translate], .site-preference-controls')) return;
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

    async function renderLanguage(locale) {
        if (!locales.includes(locale)) locale = 'combined';
        const requestId = ++languageRequest;
        language.value = locale;
        localStorage.setItem(storage.locale, locale);
        try {
            const response = await fetch('/api/translations?locale=' + encodeURIComponent(locale), {
                headers: { Accept: 'application/json' }
            });
            if (!response.ok) throw new Error('Language translations could not be loaded.');
            const payload = await response.json();
            if (requestId !== languageRequest) return;
            activeTranslations = payload.translations || {};
            language.removeAttribute('aria-invalid');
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
            language.setAttribute('aria-invalid', 'true');
        }
    }

    language.addEventListener('change', () => renderLanguage(language.value));
    themeSelect.addEventListener('change', () => {
        localStorage.setItem(storage.theme, themeSelect.value);
        renderTheme(themeSelect.value);
    });
    sizeSelect.addEventListener('change', () => {
        localStorage.setItem(storage.size, sizeSelect.value);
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

    renderTheme(localStorage.getItem(storage.theme) || 'auto');
    renderSize(localStorage.getItem(storage.size) || 'normal');
    await renderLanguage(localStorage.getItem(storage.locale) || 'combined');
})();
