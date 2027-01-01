(function initializeSitePreferences() {
    const translationDisabledOnPage = window.location.pathname === '/team/admin/translations';
    const storage = { locale: 'ullms-language', theme: 'ullms-theme', style: 'ullms-style', size: 'ullms-text-size' };
    const style = document.documentElement;
    const controls = document.createElement('div');
    controls.className = 'site-preference-controls';
    controls.setAttribute('role', 'region');
    controls.setAttribute('aria-label', 'Display settings');
    controls.innerHTML = `
        <button class="floating-tool-button support-bot-trigger" type="button" aria-label="Open support bot" aria-expanded="false">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 9h10M7 13h6"></path><path d="M5 19.5 6.5 16H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-7.5L5 19.5Z"></path></svg></button>
        <button class="floating-tool-button site-preference-trigger" type="button" aria-label="Display settings" aria-expanded="false" aria-controls="sitePreferencePanel">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <circle cx="12" cy="12" r="3.2" fill="none"></circle>
                <path d="M10 2.8h4l.6 2.5 1.5.9 2.5-.7 2 3.5-1.9 1.8v1.8l1.9 1.8-2 3.5-2.5-.7-1.5.9-.6 2.5h-4l-.6-2.5-1.5-.9-2.5.7-2-3.5 1.9-1.8v-1.8L3.4 9l2-3.5 2.5.7 1.5-.9Z" fill="none" stroke-linejoin="round" stroke-linecap="round"></path>
            </svg></button>
        <button class="floating-tool-button scroll-top-trigger" type="button" aria-label="Scroll to top" hidden>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 11 6-6 6 6"></path><path d="M12 5v14"></path></svg></button>`;
    const PANEL_HTML = `<section class="site-preference-panel" id="sitePreferencePanel" aria-label="Display preferences" hidden>
            <header class="site-pref-head">
                <span class="site-pref-heading-icon"><svg class="site-pref-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h16M4 17h16M8 4v6M16 14v6"></path></svg></span><p class="site-preference-title">Display preferences</p>
                <button class="site-pref-close" type="button" aria-label="Close display settings"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18"></path></svg></button>
            </header>
            <label class="site-language-control">
                <span class="site-pref-label"><svg class="site-pref-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 4h10M10 2v2M5 8c2 4 5 6 9 8M15 4c-1 6-5 10-11 13M14 20l4-10 4 10M16 16h4"></path></svg><span>Language</span></span>
                <select class="site-language-select" aria-label="Choose language"></select>
                <span class="site-language-error" data-language-message role="status" hidden></span>
            </label>
            <p class="site-pref-section-title">Appearance</p>
            <label class="site-language-control site-pref-style-row">
                <span class="site-pref-label"><svg class="site-pref-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 5h18v14H3zM3 10h18M9 10v9"></path></svg><span>Style</span></span>
                <select class="site-style-select" aria-label="Choose style">
                    <option value="standard">Standard</option><option value="classic">Classic (serif, traditional)</option><option value="modern">Modern (clean, rounded)</option><option value="professional">Professional (calm, compact)</option><option value="bold">Bold (sharp, deep blue)</option><option value="blossom">Blossom (soft, pink and lilac)</option>
                </select></label>
            <label class="site-language-control">
                <span class="site-pref-label"><svg class="site-pref-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 1-4 1 1 0 0 1 0-2h2a4 4 0 0 0 4-4 9 9 0 0 0-9-8Z M7 10h.01M10 7h.01M15 7h.01"></path></svg><span>Theme</span></span>
                <select class="site-theme-select" aria-label="Choose theme">
                    <option value="auto">Auto (time of day)</option><option value="light">Light</option><option value="ocean">Ocean (blue)</option><option value="forest">Forest (green)</option><option value="sunset">Sunset (orange)</option><option value="rose">Rose (soft pink)</option><option value="lavender">Lavender (soft purple)</option><option value="eyecare">Eye care (warm, low blue light)</option><option value="sepia">Sepia (paper)</option><option value="dark">Dark</option><option value="night">Night (dark + warm)</option>
                </select></label>
            <label class="site-language-control">
                <span class="site-pref-label"><svg class="site-pref-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 5h16M12 5v14M8 19h8"></path></svg><span>Text size</span></span>
                <select class="site-size-select" aria-label="Choose text size">
                    <option value="normal">Normal</option><option value="large">Large</option><option value="xlarge">Extra large</option>
                </select></label>
            <footer class="site-pref-footer"><button class="site-pref-reset" type="button">Reset appearance</button>
                <button class="site-pref-done" type="button">Done</button></footer>
        </section>`;
    const trigger = controls.querySelector('.site-preference-trigger');
    const supportTrigger = controls.querySelector('.support-bot-trigger');
    const scrollTop = controls.querySelector('.scroll-top-trigger');
    document.body.append(controls);
    let panel = null, language, languageMessage, themeSelect, sizeSelect, styleSelect;
    const display = window.ullmsDisplayPanel;
    if (display) for (const event of ['pointerenter', 'focus']) trigger.addEventListener(event, display.prepare, { once: true });
    let currentLocale = 'en';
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
        closePanel();
        supportTrigger.setAttribute('aria-busy', 'true');
        supportTrigger.removeAttribute('title');
        loadSupportWidget().catch(error => {
            console.error('Support chat load error:', error);
            supportTrigger.removeAttribute('aria-busy');
            supportTrigger.title = 'Support chat could not be loaded. Press again to retry.';
            document.querySelectorAll('script[src^="/js/support-widget.js"], link[href^="/css/support-widget.css"]').forEach(node => node.remove());
            supportTrigger.addEventListener('click', onFirstSupportClick, { once: true }); // press again to retry
        });
    }
    supportTrigger.addEventListener('click', onFirstSupportClick, { once: true });
    window.addEventListener('scroll', () => { scrollTop.hidden = window.scrollY < 320; }, { passive: true });
    scrollTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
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
        if (themeSelect) { themeSelect.value = theme; syncChoiceControls(); }
    }
    function renderSize(size) {
        size = boot.applySize(size);
        if (sizeSelect) { sizeSelect.value = size; syncChoiceControls(); }
    }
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
    function syncChoiceControls() {
        if (!panel) return;
        const current = themeSelect?.selectedOptions[0];
        const themeButton = panel.querySelector('.site-pref-theme-trigger');
        if (current && themeButton) {
            themeButton.querySelector('.site-pref-swatch').dataset.swatch = current.value;
            themeButton.querySelector('[data-pref-theme-label]').textContent = current.textContent.split(' (')[0];
        }
        panel.querySelectorAll('[data-pref-theme]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.prefTheme === themeSelect.value)));
        panel.querySelectorAll('[data-pref-size]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.prefSize === sizeSelect.value)));
    }
    function setThemeMenu(open) {
        const menu = panel?.querySelector('.site-pref-theme-menu');
        const button = panel?.querySelector('.site-pref-theme-trigger');
        if (!menu || !button) return;
        menu.hidden = !open;
        button.setAttribute('aria-expanded', String(open));
    }
    function syncMusicControls(state) {
        // Resolve the default inside the body. Nested optional calls in parameter
        // initializers can be emitted with an out-of-scope receiver by the TV transpiler.
        if (state === undefined) {
            const player = window.ullmsNewYearExperience;
            state = player && typeof player.getMusicState === 'function' ? player.getMusicState() : null;
        }
        const input = panel?.querySelector('[data-pref-music]');
        if (!input) return;
        input.disabled = !state;
        input.checked = Boolean(state && (state.enabled ?? state.playing));
        const volume = panel.querySelector('[data-pref-volume]');
        const volumeRow = panel.querySelector('.site-pref-volume');
        volumeRow.hidden = !input.checked;
        if (state) {
            volume.value = String(Math.round(state.volume * 100));
            volume.setAttribute('aria-valuetext', volume.value + '%');
            volumeRow.querySelector('output').textContent = volume.value + '%';
        }
        panel.querySelector('[data-pref-music-status]').textContent = state?.waitingForGesture ? 'Music will start after you interact with the page.' : state?.error ? 'Music could not start. Switch off and on to try again.' : state?.pending ? 'Loading music…' : state?.intermission ? 'Quiet interval…' : !state ? 'Music is not available yet.' : '';
    }
    window.addEventListener('ullms:special-theme-music-state', event => syncMusicControls(event.detail));
    function syncSeasonSettings() {
        const activeOccasions = (document.documentElement.dataset.specialDay || '').split(/\s+/).filter(Boolean);
        display?.syncSeasonSettings(panel, activeOccasions, syncMusicControls);
    }
    function buildPanel() {
        const holder = document.createElement('div');
        holder.innerHTML = PANEL_HTML;
        panel = holder.firstElementChild;
        controls.append(panel);
        display?.watchSeasons(panel, syncSeasonSettings);
        display?.watchDismissal(panel, controls, trigger, closePanel, setThemeMenu);
        language = panel.querySelector('.site-language-select');
        languageMessage = panel.querySelector('[data-language-message]');
        themeSelect = panel.querySelector('.site-theme-select');
        sizeSelect = panel.querySelector('.site-size-select');
        styleSelect = panel.querySelector('.site-style-select');
        const reset = panel.querySelector('.site-pref-reset');
        reset.addEventListener('click', () => {
            setPreference(storage.theme, 'auto');
            setPreference(storage.style, 'standard');
            setPreference(storage.size, 'normal');
            renderTheme('auto', true);
            renderStyle('standard');
            renderSize('normal');
        });
        const closeAndFocus = () => { closePanel(); trigger.focus(); };
        panel.querySelector('.site-pref-close').addEventListener('click', closeAndFocus);
        panel.querySelector('.site-pref-done').addEventListener('click', closeAndFocus);
        language.add(new Option('English', 'en'));
        language.value = currentLocale;
        themeSelect.value = boot.applyTheme(getPreference(storage.theme, 'auto'));
        sizeSelect.value = boot.applySize(getPreference(storage.size, 'normal'));
        styleSelect.value = boot.applyStyle(getPreference(storage.style, 'standard'));
        display?.buildChoiceControls(panel, themeSelect, sizeSelect, setThemeMenu, syncChoiceControls);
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
    let prefFrame = 0;
    function fitPreferences() {
        if (!panel || panel.hidden) return;
        const view = window.visualViewport;
        const top = view ? view.offsetTop : 0;
        const bottom = top + (view ? view.height : window.innerHeight);
        const rect = controls.getBoundingClientRect();
        const room = Math.floor(Math.min(rect.top, bottom) - top - 24);
        panel.style.setProperty('--pref-room', Math.max(0, room) + 'px');
        panel.classList.toggle('site-pref-short', room < 260);
        panel.style.setProperty('--pref-top', (top + 8) + 'px');
        panel.style.setProperty('--pref-bottom', Math.max(8, window.innerHeight - bottom + 8) + 'px');
    }
    function fitPreferencesSoon() {
        if (panel && !panel.hidden && !prefFrame) prefFrame = requestAnimationFrame(() => {
            prefFrame = 0;
            fitPreferences();
        });
    }
    display?.watchSize(controls, fitPreferencesSoon);
    function closePanel() {
        if (!panel) return;
        setThemeMenu(false);
        panel.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        controls.classList.remove('is-open');
    }
    trigger.addEventListener('click', () => {
        display?.prepare();
        if (!panel) buildPanel();
        const open = trigger.getAttribute('aria-expanded') !== 'true';
        trigger.setAttribute('aria-expanded', String(open));
        panel.hidden = !open;
        controls.classList.toggle('is-open', open);
        if (open) {
            window.dispatchEvent(new CustomEvent('ullms:panel-open', { detail: 'display' }));
            syncSeasonSettings();
            fitPreferences();
            syncMusicControls();
            panel.querySelector('.site-pref-close').focus({ preventScroll: true });
        }
        if (open && !(window.ullmsTranslator && language.options.length > 1)) connectLanguageList();
    });
    window.addEventListener('ullms:panel-open', event => { if (event.detail === 'support') closePanel(); });
    window.addEventListener('storage', event => {
        if (event.key === storage.theme || event.key === null) renderTheme(getPreference(storage.theme, 'auto'));
    });
    renderTheme(getPreference(storage.theme, 'auto'));
    renderSize(getPreference(storage.size, 'normal'));
    renderStyle(getPreference(storage.style, 'standard'));
    currentLocale = getPreference(storage.locale, 'en');
    if (currentLocale !== 'en') {
        applyLanguage(currentLocale).catch(error => {
            console.error('Language preference error:', error);
            currentLocale = 'en';
        });
    }
})();
