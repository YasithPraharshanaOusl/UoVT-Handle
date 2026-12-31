/* Runs synchronously inside <head> (server.js inlines this file), so the saved theme, text size and style
   are on <html> before the first paint. It never waits for the network.
   site-preferences.js calls window.ullmsTheme.* so there is one mapping only.
   It also keeps <meta name="theme-color"> and <html lang> in step with the saved choices.
   Storage keys keep the lowercase "ullms-" prefix on purpose: they are code identifiers, not brand text. */
(function bootTheme() {
    var root = document.documentElement;
    var THEMES = ['auto', 'light', 'ocean', 'forest', 'sunset', 'rose', 'lavender', 'eyecare', 'sepia', 'dark', 'night'];
    var SIZES = ['normal', 'large', 'xlarge'];
    var STYLES = ['standard', 'classic', 'modern', 'professional', 'bold', 'blossom'];
    // Same pattern as STAFF_PAGE in server.js (a test keeps the two equal): staff pages have no translations and keep their own colours.
    var STAFF_PAGE = /^\/(?:translate|lecturer|translator)(?:\/|$)|^\/team(?:\/(?:admin|resource-studio|develop|support|management|moderator|translator|lecturer|collaboration|chat|representative\/chat)(?:\/|$)|\/?$)/;
    // Browser bar colour for the tone themes (the same page background each tone uses in theme.css).
    var TONE_COLORS = { rose: '#fff6f9', lavender: '#f9f6ff', eyecare: '#fffaf0', sepia: '#f4ecd8', ocean: '#f0f9ff', forest: '#f4fbf6', sunset: '#fffaf5' };
    var LOCALE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/;
    function onStaffPage() { try { return STAFF_PAGE.test(location.pathname); } catch (error) { return false; } }

    function read(key, fallback) {
        try { return localStorage.getItem(key) || fallback; } catch (error) { return fallback; }
    }

    // data-theme = light | dark (colour scheme)
    // data-tone  = none | eyecare | sepia | rose | lavender | ocean | forest | sunset | warm (night)
    // data-warmth = warm   (the amber low-blue-light layer, separate from the palette)
    function applyTheme(theme) {
        if (THEMES.indexOf(theme) < 0) theme = 'auto';
        var resolved = theme;
        if (theme === 'auto') {
            var hour = new Date().getHours();
            resolved = hour >= 19 || hour < 6 ? 'night' : hour >= 17 ? 'eyecare' : 'light';
        }
        var dark = resolved === 'dark' || resolved === 'night';
        root.dataset.theme = dark ? 'dark' : 'light';
        root.dataset.tone = resolved === 'night' ? 'warm'
            : resolved === 'eyecare' ? 'eyecare'
            : resolved === 'sepia' ? 'sepia'
            : ['rose', 'lavender', 'ocean', 'forest', 'sunset'].includes(resolved) ? resolved : 'none';
        if (resolved === 'eyecare' || resolved === 'night') root.dataset.warmth = 'warm';
        else delete root.dataset.warmth;
        root.style.colorScheme = dark ? 'dark' : 'light';
        applyThemeColor(resolved, dark);
        return theme;
    }

    // <meta name="theme-color"> follows the chosen theme: one tag without a media rule, placed before the page's own light and dark tags.
    // Light and dark use the colours head-meta.js wrote for this space; the tone themes (Rose, Sepia ...) use their own page colour.
    function applyThemeColor(resolved, dark) {
        try {
            var head = document.head;
            if (!head || !head.querySelectorAll) return;
            var own = head.querySelectorAll('meta[name="theme-color"]');
            var light = null, night = null, first = null;
            for (var i = 0; i < own.length; i++) {
                if (own[i].hasAttribute('data-ullms-theme-color')) continue;
                if (!first) first = own[i];
                if (/dark/.test(own[i].getAttribute('media') || '')) night = own[i].getAttribute('content'); else light = own[i].getAttribute('content');
            }
            var color = !onStaffPage() && TONE_COLORS[resolved] ? TONE_COLORS[resolved] : (dark ? night : light);
            if (!color) return;
            var tag = head.querySelector('meta[data-ullms-theme-color]');
            if (!tag) {
                tag = document.createElement('meta');
                tag.setAttribute('name', 'theme-color');
                tag.setAttribute('data-ullms-theme-color', '');
                head.insertBefore(tag, first);
            }
            tag.setAttribute('content', color);
        } catch (error) { /* the bar colour is a nicety, never a reason to stop the page */ }
    }

    // <html lang> follows the saved language before first paint; site-preferences.js confirms it against the real language list.
    function applyLang(locale) {
        if (onStaffPage()) return 'en';
        if (!LOCALE.test(String(locale))) locale = 'en';
        root.lang = locale;
        return locale;
    }

    // A user's theme choice fades the colours instead of jumping: html gets the class `theme-changing` for one short moment
    // (theme.css transitions only colour properties while it is there). Page load and Auto never use it, so there is no fade-in flash.
    // A second choice restarts the timer, and the class always ends, so it can never stay on the page.
    var CHANGE_MS = 260;
    var changeTimer = 0;
    function switchTheme(theme) {
        var reduce = false;
        try { reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (error) { reduce = false; }
        if (!reduce) {
            root.classList.add('theme-changing');
            clearTimeout(changeTimer);
            changeTimer = setTimeout(function () { root.classList.remove('theme-changing'); }, CHANGE_MS);
        }
        return applyTheme(theme);
    }

    function applySize(size) {
        if (SIZES.indexOf(size) < 0) size = 'normal';
        root.dataset.textSize = size;
        return size;
    }

    function applyStyle(name) {
        if (STYLES.indexOf(name) < 0) name = 'standard';
        if (name === 'standard') delete root.dataset.style; else root.dataset.style = name;
        return name;
    }

    window.ullmsTheme = { THEMES: THEMES, SIZES: SIZES, STYLES: STYLES, read: read, applyTheme: applyTheme, switchTheme: switchTheme, applySize: applySize, applyStyle: applyStyle, applyLang: applyLang };
    applyTheme(read('ullms-theme', 'auto'));
    applySize(read('ullms-text-size', 'normal'));
    applyStyle(read('ullms-style', 'standard'));
    applyLang(read('ullms-language', 'en'));
})();

