(function initializeSitePreferences() {
    const translationDisabledOnPage = window.location.pathname === '/team/admin/translations';
    const storage = {
        locale: 'ullms-language',
        theme: 'ullms-theme',
        style: 'ullms-style',
        size: 'ullms-text-size'
    };
    const style = document.documentElement;
    const controls = document.createElement('div');
    controls.className = 'site-preference-controls';
    controls.setAttribute('role', 'region');
    controls.setAttribute('aria-label', 'Display settings');
    controls.innerHTML = `
        <button class="floating-tool-button support-bot-trigger" type="button" aria-label="Open support bot" aria-expanded="false">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 9h10M7 13h6"></path><path d="M5 19.5 6.5 16H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-7.5L5 19.5Z"></path></svg>
        </button>
        <button class="floating-tool-button site-preference-trigger" type="button" aria-label="Display settings" aria-expanded="false" aria-controls="sitePreferencePanel">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <circle cx="12" cy="12" r="3.2" fill="none"></circle>
                <path d="M10 2.8h4l.6 2.5 1.5.9 2.5-.7 2 3.5-1.9 1.8v1.8l1.9 1.8-2 3.5-2.5-.7-1.5.9-.6 2.5h-4l-.6-2.5-1.5-.9-2.5.7-2-3.5 1.9-1.8v-1.8L3.4 9l2-3.5 2.5.7 1.5-.9Z" fill="none" stroke-linejoin="round" stroke-linecap="round"></path>
            </svg>
        </button>
        <button class="floating-tool-button scroll-top-trigger" type="button" aria-label="Scroll to top" hidden>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 11 6-6 6 6"></path><path d="M12 5v14"></path></svg>
        </button>`;
    const PANEL_HTML = `<section class="site-preference-panel" id="sitePreferencePanel" aria-label="Display preferences" hidden>
            <p class="site-preference-title">Display preferences</p>
            <label class="site-language-control">
                <span>Language</span>
                <select class="site-language-select" aria-label="Choose language"></select>
                <span class="site-language-error" data-language-message role="status" hidden></span>
            </label>
            <label class="site-language-control">
                <span>Style</span>
                <select class="site-style-select" aria-label="Choose style">
                    <option value="standard">Standard</option>
                    <option value="classic">Classic (serif, traditional)</option>
                    <option value="modern">Modern (clean, rounded)</option>
                    <option value="professional">Professional (calm, compact)</option>
                    <option value="bold">Bold (sharp, deep blue)</option>
                    <option value="blossom">Blossom (soft, pink and lilac)</option>
                </select>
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
            <section class="site-special-theme-settings" data-special-theme-settings hidden aria-label="Special theme settings">
                <div class="site-special-theme-heading">
                    <span class="site-special-theme-kicker">Seasonal experience</span>
                    <strong data-special-theme-name>Special theme</strong>
                </div>
                <label class="site-special-theme-toggle">
                    <input type="checkbox" data-special-theme-effects checked>
                    <span><strong>Animations & effects</strong><small>Show the seasonal visual effects</small></span>
                </label>
            </section>
        </section>`;
    const trigger = controls.querySelector('.site-preference-trigger');
    const supportTrigger = controls.querySelector('.support-bot-trigger');
    const scrollTop = controls.querySelector('.scroll-top-trigger');
    document.body.append(controls);
    // The display panel is built on the first press of the gear (button first, like the chat), so the page does not carry it until needed.
    let panel = null;
    let language = null;
    let languageMessage = null;
    let themeSelect = null;
    let sizeSelect = null;
    let styleSelect = null;
    let currentLocale = 'en';

    // ---- Support chat: loaded on first use (pages/js/support-widget.js + support-widget.css) ----
    // The button is on the page at once; the panel, its styles and its code are downloaded only when the button is pressed.
    function loadSupportWidget() {
        const version = encodeURIComponent(document.documentElement.dataset.appVersion || 'dev');
        const css = new Promise(resolve => {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = '/css/support-widget.css?v=' + version;
            link.addEventListener('load', resolve);
            link.addEventListener('error', resolve); // an unstyled panel is better than none
            document.head.append(link);
        });
        const js = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = '/js/support-widget.js?v=' + version;
            script.addEventListener('load', resolve);
            script.addEventListener('error', () => reject(new Error('Support chat could not be loaded.')));
            document.body.append(script);
        });
        return css.then(() => js);
    }
    function onFirstSupportClick() {
        supportTrigger.setAttribute('aria-busy', 'true');
        loadSupportWidget().catch(error => {
            console.error('Support chat load error:', error);
            supportTrigger.removeAttribute('aria-busy');
            supportTrigger.title = 'Support chat could not be loaded. Press again to retry.';
            document.querySelectorAll('script[src^="/js/support-widget.js"], link[href^="/css/support-widget.css"]').forEach(node => node.remove());
            supportTrigger.addEventListener('click', onFirstSupportClick, { once: true }); // press again to retry
        });
    }
    supportTrigger.addEventListener('click', onFirstSupportClick, { once: true });
    window.addEventListener('scroll', () => {
        scrollTop.hidden = window.scrollY < 320;
    }, { passive: true });
    scrollTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

    // One mapping for theme, size and style lives in theme-boot.js (it also runs in <head> before first paint).
    const boot = window.ullmsTheme;
    // Web fonts are only downloaded for the style the person picked (see pages/css/styles.css).
    const STYLE_FONTS = {
        classic: 'Libre+Baskerville:wght@400;700&family=Source+Sans+3:wght@400;600;700',
        modern: 'Plus+Jakarta+Sans:wght@400;500;600;700;800',
        professional: 'IBM+Plex+Sans:wght@400;500;600;700',
        bold: 'Barlow:wght@400;500;600;700&family=Barlow+Semi+Condensed:wght@600;700',
        blossom: 'Quicksand:wght@500;600;700&family=Nunito:wght@400;600;700;800'
    };
    function renderStyle(name) {
        name = boot.applyStyle(name);
        if (styleSelect) styleSelect.value = name;
        if (STYLE_FONTS[name] && !document.querySelector(`link[data-style-font="${name}"]`)) {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.dataset.styleFont = name;
            link.href = 'https://fonts.googleapis.com/css2?family=' + STYLE_FONTS[name] + '&display=swap';
            document.head.append(link);
        }
    }

    function renderTheme(theme, animate) {
        theme = animate && boot.switchTheme ? boot.switchTheme(theme) : boot.applyTheme(theme);
        if (themeSelect) themeSelect.value = theme;
    }

    function renderSize(size) {
        size = boot.applySize(size);
        if (sizeSelect) sizeSelect.value = size;
    }

    // Storage is optional: private modes and blocked-storage settings make it throw, and the page must work without it.
    function getPreference(key, fallback) { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } }
    function setPreference(key, value) { try { localStorage.setItem(key, value); } catch { /* not saved, still applied */ } }

    function versionQuery() { return encodeURIComponent(document.documentElement.dataset.appVersion || 'dev'); }

    // ---- Translator: loaded only when the saved language is not English or the panel is opened (pages/js/site-translator.js) ----
    let translatorRequest = null;
    function loadTranslator() {
        if (window.ullmsTranslator) return Promise.resolve(window.ullmsTranslator);
        if (translatorRequest) return translatorRequest;
        translatorRequest = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = '/js/site-translator.js?v=' + versionQuery();
            script.addEventListener('load', () => resolve(window.ullmsTranslator));
            script.addEventListener('error', () => { script.remove(); reject(new Error('Translator could not be loaded.')); });
            document.body.append(script);
        }).catch(error => { translatorRequest = null; throw error; }); // the next try may succeed
        return translatorRequest;
    }
    function applyLanguage(locale) {
        return loadTranslator().then(translator => translator.setLocale(locale, {
            disabledOnPage: translationDisabledOnPage,
            save(value) { currentLocale = value; setPreference(storage.locale, value); }
        }));
    }
    function connectLanguageList() {
        if (!language) return;
        loadTranslator()
            .then(translator => translator.loadLanguages().then(() => translator.attachPanel(language, languageMessage, currentLocale)))
            .catch(error => {
                console.error('Site language list error:', error);
                languageMessage.textContent = 'Additional languages are temporarily unavailable. The site remains in English.';
                languageMessage.hidden = false;
            });
    }

    function buildPanel() {
        const holder = document.createElement('div');
        holder.innerHTML = PANEL_HTML;
        panel = holder.firstElementChild;
        controls.append(panel);
        language = panel.querySelector('.site-language-select');
        languageMessage = panel.querySelector('[data-language-message]');
        themeSelect = panel.querySelector('.site-theme-select');
        sizeSelect = panel.querySelector('.site-size-select');
        styleSelect = panel.querySelector('.site-style-select');
        const specialSettings = panel.querySelector('[data-special-theme-settings]');
        const specialName = panel.querySelector('[data-special-theme-name]');
        const specialEffects = panel.querySelector('[data-special-theme-effects]');
        const specialLabels = {
            'new-year': 'New Year', 'sinhala-tamil-new-year': 'Sinhala & Tamil New Year',
            'vesak': 'Vesak', 'poson': 'Poson', 'asala': 'Esala',
            'christmas': 'Christmas', 'christmas-day': 'Christmas',
            'ramadan': 'Ramadan', 'deepavali': 'Deepavali', 'diwali': 'Deepavali',
            'maha-shivaratri': 'Maha Shivaratri', 'teachers-day': "Teachers' Day",
            'womens-day': "Women's Day", 'mens-day': "Men's Day", 'valentines-day': "Valentine's Day"
        };
        function syncSpecialThemeSettings() {
            const active = (style.dataset.specialDay || '').split(/\\s+/).filter(Boolean);
            const preview = new URLSearchParams(location.search).get('ullmsThemePreview');
            const eventId = active[0] || (preview && preview !== '0' ? preview : '');
            const label = specialLabels[eventId];
            specialSettings.hidden = !label;
            if (label) {
                specialName.textContent = label + ' settings';
                try { specialEffects.checked = localStorage.getItem('ullms-festive-effects') !== 'off'; }
                catch { specialEffects.checked = true; }
            }
        }
        specialEffects.addEventListener('change', () => {
            try { localStorage.setItem('ullms-festive-effects', specialEffects.checked ? 'on' : 'off'); } catch { /* session-only fallback */ }
            style.classList.toggle('festive-effects-off', !specialEffects.checked);
            window.dispatchEvent(new CustomEvent('ullms:special-theme-effects', { detail: { enabled: specialEffects.checked } }));
        });
        syncSpecialThemeSettings();
        const specialThemeObserver = new MutationObserver(syncSpecialThemeSettings);
        specialThemeObserver.observe(root, { attributes: true, attributeFilter: ['data-special-day'] });

        language.add(new Option('English', 'en'));
        language.value = currentLocale;
        themeSelect.value = boot.applyTheme(getPreference(storage.theme, 'auto'));
        sizeSelect.value = boot.applySize(getPreference(storage.size, 'normal'));
        styleSelect.value = boot.applyStyle(getPreference(storage.style, 'standard'));
        language.addEventListener('change', () => applyLanguage(language.value));
        themeSelect.addEventListener('change', () => {
            setPreference(storage.theme, themeSelect.value);
            renderTheme(themeSelect.value, true);
        });
        styleSelect.addEventListener('change', () => {
            setPreference(storage.style, styleSelect.value);
            renderStyle(styleSelect.value);
        });
        sizeSelect.addEventListener('change', () => {
            setPreference(storage.size, sizeSelect.value);
            renderSize(sizeSelect.value);
        });
    }
    function closePanel() {
        if (!panel) return;
        panel.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        controls.classList.remove('is-open');
    }
    trigger.addEventListener('click', () => {
        if (!panel) buildPanel();
        const open = trigger.getAttribute('aria-expanded') !== 'true';
        trigger.setAttribute('aria-expanded', String(open));
        panel.hidden = !open;
        controls.classList.toggle('is-open', open);
        if (open) window.dispatchEvent(new CustomEvent('ullms:panel-open', { detail: 'display' })); // the support chat closes itself: both panels grow upward from the same buttons
        if (open && !(window.ullmsTranslator && language.options.length > 1)) connectLanguageList();
    });
    window.addEventListener('ullms:panel-open', event => { if (event.detail === 'support') closePanel(); });
    document.addEventListener('pointerdown', event => {
        if (panel && !controls.contains(event.target) && !panel.hidden) closePanel();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && panel && !panel.hidden) {
            closePanel();
            trigger.focus();
        }
    });

    renderTheme(getPreference(storage.theme, 'auto'));
    renderSize(getPreference(storage.size, 'normal'));
    renderStyle(getPreference(storage.style, 'standard'));
    // English is the default: no language list, no translation request and no translator file. Only another saved language starts them.
    currentLocale = getPreference(storage.locale, 'en');
    if (currentLocale !== 'en') {
        applyLanguage(currentLocale).catch(error => {
            console.error('Language preference error:', error);
            currentLocale = 'en';
        });
    }
})();
