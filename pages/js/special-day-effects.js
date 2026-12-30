// Public/student special-day banner and seasonal effects.
// Calendar dates come from the public API; decorative effects are rendered locally and never alter the saved theme.
// Christmas and Avurudu artwork use separate, lazy-loaded visual layers. Neither replaces the site's theme or layout.
(() => {
    const KEY = 'ullms-special-days-v7';
    const FX_KEY = 'ullms-festive-effects';
    const MUSIC_KEY = 'ullms-festive-music';
    const CACHE_MS = 15 * 60 * 1000;
    const root = document.documentElement;
    const dayFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' });
    function localToday() {
        const values = Object.fromEntries(dayFormatter.formatToParts(new Date()).map(part => [part.type, part.value]));
        return values.year + '-' + values.month + '-' + values.day;
    }
    let today = localToday(), serverOffset = 0, nextChangeAt = 0, refreshTimer, countdownTimer, eventsKey = '', refreshing = false;
    const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
    const write = value => { try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* effects work without storage */ } };
    const effectsPaused = () => { try { return localStorage.getItem(FX_KEY) === 'off'; } catch { return false; } };
    let bannerMusicEnabled = (() => { try { return localStorage.getItem(MUSIC_KEY) !== 'off'; } catch { return true; } })();
    let stylesReady = null;
    let themeStylesReady = null;
    let avuruduStylesReady = null;
    let occasionStylesReady = null;
    const PREMIUM_OCCASIONS = new Set(['new-year', 'vesak', 'poson', 'asala']);

    // Shared frequency-reactive glow for every special-day theme.
    // Audio owners dispatch: ullms:special-theme-audio { audio, active }.
    let themeAudioContext = null, themeAudioSource = null, themeAnalyser = null;
    let themeAudioElement = null, themeAudioSourceElement = null, themeAudioFrame = 0, themeAudioOverlay = null;
    let themeAudioEnergy = 0, themeAudioTarget = 0;
    const audioMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    function stopThemeAudioGlow() {
        cancelAnimationFrame(themeAudioFrame);
        themeAudioFrame = 0;
        themeAudioTarget = 0;
        themeAudioEnergy = 0;
        themeAudioOverlay?.remove();
        themeAudioOverlay = null;
        root.style.removeProperty('--special-audio-energy');
    }
    function ensureThemeAudioOverlay() {
        if (themeAudioOverlay?.isConnected) return;
        themeAudioOverlay = document.createElement('div');
        themeAudioOverlay.className = 'special-theme-audio-glow';
        themeAudioOverlay.setAttribute('aria-hidden', 'true');
        document.body.append(themeAudioOverlay);
    }
    function animateThemeAudioGlow() {
        if (!themeAnalyser || !themeAudioElement || themeAudioElement.paused ||
            !root.dataset.specialDay || root.classList.contains('festive-effects-off') ||
            audioMotion.matches || document.visibilityState === 'hidden') {
            stopThemeAudioGlow();
            return;
        }
        const bins = new Uint8Array(themeAnalyser.frequencyBinCount);
        themeAnalyser.getByteFrequencyData(bins);
        const sample = (from, to) => {
            let sum = 0, count = 0;
            for (let i = from; i < Math.min(to, bins.length); i++) { sum += bins[i]; count++; }
            return count ? sum / count / 255 : 0;
        };
        // Bass and mid frequencies create a restrained luminance pulse, not a waveform.
        const bass = sample(1, 12), mids = sample(12, 72), highs = sample(72, 180);
        themeAudioTarget = Math.min(1, bass * .48 + mids * .38 + highs * .14);
        themeAudioEnergy += (themeAudioTarget - themeAudioEnergy) * .16;
        ensureThemeAudioOverlay();
        root.style.setProperty('--special-audio-energy', String(themeAudioEnergy.toFixed(3)));
        themeAudioFrame = requestAnimationFrame(animateThemeAudioGlow);
    }
    async function startThemeAudioGlow(audio) {
        if (!(audio instanceof HTMLMediaElement)) return;
        themeAudioElement = audio;
        try {
            if (!themeAudioContext) themeAudioContext = new (window.AudioContext || window.webkitAudioContext)();
            // Do not reroute a playing element through a suspended context: native playback
            // must remain audible until the browser allows Web Audio.
            if (themeAudioContext.state !== 'running') await themeAudioContext.resume();
            if (themeAudioElement !== audio || audio.paused) return;
            if (!themeAudioSource || themeAudioSourceElement !== audio) {
                // An event change can mount a new player. Disconnect the old graph first.
                themeAudioSource?.disconnect();
                themeAnalyser?.disconnect();
                themeAudioSource = themeAudioContext.createMediaElementSource(audio);
                themeAudioSourceElement = audio;
                themeAnalyser = themeAudioContext.createAnalyser();
                themeAnalyser.fftSize = 512;
                themeAnalyser.smoothingTimeConstant = .82;
                themeAudioSource.connect(themeAnalyser);
                themeAnalyser.connect(themeAudioContext.destination);
            }
            cancelAnimationFrame(themeAudioFrame);
            animateThemeAudioGlow();
        } catch (error) {
            // Cross-origin audio without bucket CORS permission cannot be analysed.
            console.warn('[special-theme] Audio-reactive glow unavailable; music playback remains unaffected.', error);
            stopThemeAudioGlow();
        }
    }
    window.addEventListener('ullms:special-theme-audio', event => {
        const audio = event.detail?.audio;
        if (!event.detail?.active) { stopThemeAudioGlow(); return; }
        startThemeAudioGlow(audio);
    });
    function syncBannerToggle(button, includesMusic) {
        const paused = root.classList.contains('festive-effects-off') && (!includesMusic || !bannerMusicEnabled);
        const subject = includesMusic ? 'festive animations and music' : 'festive animations';
        const label = (paused ? 'Resume ' : 'Pause ') + subject;
        button.setAttribute('aria-pressed', String(paused));
        button.setAttribute('aria-label', label);
        button.title = label;
    }
    function syncBannerToggles() {
        document.querySelectorAll('.christmas-fx-toggle').forEach(button => {
            syncBannerToggle(button, button.dataset.includesMusic === 'true');
        });
    }
    window.addEventListener('ullms:special-theme-music', event => {
        bannerMusicEnabled = event.detail?.enabled === true;
        syncBannerToggles();
    });
    window.addEventListener('ullms:special-theme-effects', () => {
        const paused = root.classList.contains('festive-effects-off');
        syncBannerToggles();
        if (paused) stopThemeAudioGlow();
        else if (themeAudioElement && !themeAudioElement.paused) startThemeAudioGlow(themeAudioElement);
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') stopThemeAudioGlow();
        else if (themeAudioElement && !themeAudioElement.paused && root.dataset.specialDay) startThemeAudioGlow(themeAudioElement);
    });

    let avuruduStudioReady = null;
    function loadStylesheet(path, marker) {
        return new Promise(resolve => {
            const existing = document.querySelector('link[data-special-day-styles="' + marker + '"]');
            if (existing) { resolve(true); return; }
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = path + '?v=' + encodeURIComponent(root.dataset.appVersion || 'dev') + '&r=10';
            link.dataset.specialDayStyles = marker;
            link.onload = () => resolve(true);
            link.onerror = () => { link.remove(); resolve(false); };
            document.head.append(link);
        });
    }
    // Wait for the relevant visual layer before appending any decoration.
    function loadStyles(includeAvurudu = false) {
        if (!stylesReady) stylesReady = loadStylesheet('/css/special-day-effects.css', 'base');
        if (!themeStylesReady) themeStylesReady = loadStylesheet('/css/special-day-theme-layers.css', 'themes');
        const styles = [stylesReady, themeStylesReady];
        if (includeAvurudu) {
            if (!avuruduStylesReady) avuruduStylesReady = loadStylesheet('/css/avurudu-special-effects.css', 'avurudu');
            styles.push(avuruduStylesReady);
        }
        return Promise.all(styles).then(results => results.every(Boolean));
    }
    function markup(html) {
        const template = document.createElement('template');
        template.innerHTML = html.trim();
        return template.content.firstElementChild;
    }
    // Every injected decoration carries one removable marker so event changes clean up consistently.
    function mark(node) {
        node.setAttribute('data-special-day-deco', '');
        return node;
    }

    function removeEffects() {
        stopThemeAudioGlow();
        clearInterval(countdownTimer);
        delete root.dataset.specialDay;
        delete root.dataset.studentHeroEvent;
        root.classList.remove('festive-effects-off');
        window.ullmsNewYearExperience?.destroy?.();
        window.ullmsNewYearExperience = null;
        document.querySelector('.special-day-banner')?.remove();
        document.querySelector('.special-day-atmosphere')?.remove();
        document.querySelector('.special-day-particle-field')?.remove();
        document.querySelectorAll('[data-special-day-deco]').forEach(node => node.remove());
        delete root.dataset.specialDayPreview;
        delete root.dataset.occasionPremium;
        delete root.dataset.nyEdition;
        root.classList.remove('avurudu-document-hidden');
    }
    /* ---------- inline artwork (static, trusted markup; no page data is ever put into it) ---------- */
    const SPRITE = `
<svg class="xm-sprite" width="0" height="0" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="xm-grad-gold" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%"/><stop offset="55%"/><stop offset="100%"/></linearGradient>
    <linearGradient id="xm-grad-star" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%"/><stop offset="60%"/><stop offset="100%"/></linearGradient>
    <linearGradient id="xm-grad-crimson" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%"/><stop offset="55%"/><stop offset="100%"/></linearGradient>
    <linearGradient id="xm-grad-hide" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%"/><stop offset="58%"/><stop offset="100%"/></linearGradient>
    <linearGradient id="xm-grad-sack" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%"/><stop offset="100%"/></linearGradient>
    <linearGradient id="xm-grad-leaf-a" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%"/><stop offset="100%"/></linearGradient>
    <linearGradient id="xm-grad-leaf-b" x1="100%" y1="0%" x2="0%" y2="100%"><stop offset="0%"/><stop offset="100%"/></linearGradient>
    <linearGradient id="xm-grad-tier" x1="50%" y1="0%" x2="50%" y2="100%"><stop offset="0%" stop-opacity="0.7"/><stop offset="100%" stop-opacity="0.34"/></linearGradient>
    <radialGradient id="xm-halo-warm" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-opacity="0.95"/><stop offset="32%" stop-opacity="0.45"/><stop offset="100%" stop-opacity="0"/></radialGradient>
    <radialGradient id="xm-halo-amber" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-opacity="0.95"/><stop offset="35%" stop-opacity="0.42"/><stop offset="100%" stop-opacity="0"/></radialGradient>
    <radialGradient id="xm-halo-red" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-opacity="0.9"/><stop offset="35%" stop-opacity="0.4"/><stop offset="100%" stop-opacity="0"/></radialGradient>
    <radialGradient id="xm-halo-green" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-opacity="0.9"/><stop offset="35%" stop-opacity="0.4"/><stop offset="100%" stop-opacity="0"/></radialGradient>
    <radialGradient id="xm-halo-nose" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-opacity="0.98"/><stop offset="45%" stop-opacity="0.52"/><stop offset="100%" stop-opacity="0"/></radialGradient>
    <radialGradient id="xm-halo-star" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-opacity="0.72"/><stop offset="40%" stop-opacity="0.22"/><stop offset="100%" stop-opacity="0"/></radialGradient>
    <g id="xm-flake-arm" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
      <line x1="18" y1="18" x2="18" y2="3.5"/><path d="M14.2 8.2 L18 12 L21.8 8.2"/><path d="M15.4 13.5 L18 16 L20.6 13.5"/>
    </g>
    <symbol id="xm-flake" viewBox="0 0 36 36">
      <use href="#xm-flake-arm"/><use href="#xm-flake-arm" transform="rotate(60 18 18)"/><use href="#xm-flake-arm" transform="rotate(120 18 18)"/>
      <use href="#xm-flake-arm" transform="rotate(180 18 18)"/><use href="#xm-flake-arm" transform="rotate(240 18 18)"/><use href="#xm-flake-arm" transform="rotate(300 18 18)"/>
      <circle cx="18" cy="18" r="2.4" fill="currentColor"/>
    </symbol>
  </defs>
</svg>`;

    const SPARK = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path class="xm-fill-gold-hi" d="M12 2 C12.8 8.2 15.8 11.2 22 12 C15.8 12.8 12.8 15.8 12 22 C11.2 15.8 8.2 12.8 2 12 C8.2 11.2 11.2 8.2 12 2 Z"/></svg>';
    const MINI_TREE = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
  <polygon class="xm-fill-green-hi" points="12,3 7,10 17,10"/><polygon class="xm-fill-green" points="12,7.5 5.5,15.5 18.5,15.5"/>
  <polygon class="xm-fill-green xm-stroke-green-hi" stroke-width="0.6" points="12,12.5 4.2,20 19.8,20"/>
  <rect class="xm-fill-gold-lo" x="10.6" y="20" width="2.8" height="2.6" rx="0.5"/><circle class="xm-fill-gold-hi" cx="12" cy="2.6" r="1.2"/></svg>`;
    const HOLLY_BOW = `<svg viewBox="0 0 28 24" width="26" height="22" aria-hidden="true" focusable="false">
  <path class="xm-fill-green-hi" d="M13 13 C8 11 5 6 2 8 C4 12 2 15 1 18 C6 17 9 19 13 16 Z"/>
  <path class="xm-fill-green" d="M15 13 C20 11 23 6 26 8 C24 12 26 15 27 18 C22 17 19 19 15 16 Z"/>
  <circle class="xm-fill-red-hi" cx="14" cy="12" r="2.2"/><circle class="xm-fill-red" cx="12" cy="15.2" r="2"/><circle class="xm-fill-red" cx="16" cy="15.2" r="2"/></svg>`;

    const LOGO_FLAKE = '<svg class="xm-logo-mark" viewBox="0 0 36 36" width="30" height="30" aria-hidden="true" focusable="false"><use href="#xm-flake"/></svg>';
    const FLAKE = size => `<svg class="xm-deco-flake" viewBox="0 0 36 36" width="${size}" height="${size}" aria-hidden="true" focusable="false"><use href="#xm-flake"/></svg>`;
    const ROW_ICONS = [
        // bauble
        '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="14.2" r="6.6"/><path d="M10 7.6h4M12 7.6V4.4"/><path d="M8.7 13.4c.6-1.9 2-3.1 3.5-3.3"/></svg>',
        // tree
        '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3 7.2 10h2.6L5.5 16h13l-4.3-6h2.6L12 3Z"/><path d="M12 16v4.5"/></svg>',
        // bell
        '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 16.5v-5.2a6 6 0 0 1 12 0v5.2l1.6 2H4.4l1.6-2Z"/><path d="M10 21a2 2 0 0 0 4 0"/><path d="M12 3.4V5.3"/></svg>'
    ];
    // Hanging fairy lights. [cx, cy, halo radius, halo, core fill, animation group]
    const BULBS = [
        [30.3, 27.5, 14, 'warm', 'gold-hi', 'a'], [69.6, 39, 16, 'amber', 'gold', 'b'], [111.5, 44, 15, 'red', 'red-hi', 'c'],
        [153.8, 41.8, 14, 'warm', 'gold-hi', 'a'], [194.1, 33, 12.5, 'green', 'green-hi', 'b'], [262.9, 27.6, 13.5, 'amber', 'gold', 'c'],
        [308.1, 31.5, 15, 'warm', 'gold-hi', 'a'], [358.9, 27.2, 13, 'red', 'red-hi', 'b'], [399.2, 17.8, 11.5, 'warm', 'gold-hi', 'c']
    ];
    function garland(side) {
        const bulbs = BULBS.map(([cx, cy, halo, haloName, core, group]) =>
            `<g class="bulb-group bulb-group--${group}"><circle cx="${cx}" cy="${cy}" r="${halo}" fill="url(#xm-halo-${haloName})"/>` +
            `<rect class="xm-fill-cap" x="${cx - 1.6}" y="${cy - 4.3}" width="3.2" height="2.4" rx="0.6"/>` +
            `<circle class="xm-fill-${core} xm-stroke-gold-lo" stroke-width="0.7" cx="${cx}" cy="${cy}" r="3.1"/></g>`).join('');
        return mark(markup(`<svg class="fairy-garland fairy-garland--${side}" viewBox="0 0 420 76" width="420" height="76" aria-hidden="true" focusable="false">` +
            '<path class="xm-stroke-wire" d="M-4 8 Q110 68 230 16 Q320 44 424 6" fill="none" stroke-width="1.3"/>' + bulbs + '</svg>'));
    }

    const SANTA = `<svg viewBox="0 0 380 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
  <g class="sleigh-suspension">
    <g class="stardust-trail">
      <path class="xm-stroke-gold-hi" d="M12 72 Q28 70 46 72" stroke-width="1.2" stroke-linecap="round" fill="none" opacity="0.35"/>
      <path class="xm-stroke-gold" d="M6 82 Q24 80 42 82" stroke-width="1" stroke-linecap="round" fill="none" opacity="0.28"/>
      <path class="dust-spark xm-fill-gold-hi" d="M22 44 L24 48.5 L28.5 50.5 L24 52.5 L22 57 L20 52.5 L15.5 50.5 L20 48.5 Z"/>
      <path class="dust-spark xm-fill-gold-hi" d="M34 28 L35.4 31.2 L38.6 32.6 L35.4 34 L34 37.2 L32.6 34 L29.4 32.6 L32.6 31.2 Z"/>
      <path class="dust-spark xm-fill-gold-hi" d="M18 66 L19.2 68.8 L22 70 L19.2 71.2 L18 74 L16.8 71.2 L14 70 L16.8 68.8 Z"/>
      <circle class="dust-spark xm-fill-gold-hi" cx="30" cy="60" r="2"/>
      <circle class="dust-spark xm-fill-gold" cx="10" cy="54" r="1.5"/>
      <circle class="dust-spark xm-fill-gold-hi" cx="38" cy="76" r="1.8"/>
    </g>
    <g class="xm-stroke-gold-hi" fill="none" stroke-width="1.35" stroke-linecap="round" opacity="0.86">
      <path d="M119 52 Q168 68 220 50"/><path d="M220 50 Q268 60 314 41"/><path d="M119 53.5 Q172 73 218 55" opacity="0.62"/>
    </g>
    <g class="ornate-sleigh">
      <path d="M46 92 H126 C138 92 146 84 144 74 C143 68.5 138.5 67 136 69.5" stroke="url(#xm-grad-gold)" stroke-width="3.2" stroke-linecap="round" fill="none"/>
      <path d="M68 92 L72 76 M112 92 L116 76" stroke="url(#xm-grad-gold)" stroke-width="2.6" stroke-linecap="round"/>
      <g class="gift-load">
        <path d="M60 66 C56 50 64 41 74 44 C82 46 85 55 83 68 Z" fill="url(#xm-grad-sack)"/>
        <path class="xm-fill-gold-hi" d="M66 44 L63 39 L70 41 Z"/>
        <g transform="rotate(-12 68 48)"><rect class="xm-fill-green-hi" x="61" y="40" width="14" height="12" rx="1.6"/><rect class="xm-fill-gold-hi" x="67" y="40" width="2.2" height="12"/><rect class="xm-fill-gold-hi" x="61" y="45" width="14" height="2"/></g>
        <g transform="rotate(9 78 49)"><rect class="xm-fill-cream" x="72" y="42" width="13" height="11" rx="1.6"/><rect class="xm-fill-red-hi" x="77.5" y="42" width="2" height="11"/><rect class="xm-fill-red-hi" x="72" y="46.5" width="13" height="1.8"/></g>
      </g>
      <g class="santa-figure">
        <path d="M84 68 C84 52 91 45 101 45 C109 45 113 52 114 68 Z" fill="url(#xm-grad-crimson)"/>
        <rect class="xm-fill-ink" x="85" y="61" width="28" height="4" rx="1.5"/>
        <rect class="xm-stroke-gold-hi" x="98" y="60.4" width="6" height="5.2" rx="1" fill="none" stroke-width="1.3"/>
        <ellipse class="xm-fill-cream" cx="99" cy="46.5" rx="9.5" ry="3.2"/>
        <circle class="xm-fill-skin" cx="101" cy="39" r="7.2"/>
        <circle class="xm-fill-red-hi" cx="105.2" cy="40.2" r="1.5" opacity="0.65"/>
        <circle class="xm-fill-ink" cx="104.8" cy="37.4" r="1"/>
        <path class="xm-fill-cream" d="M95.5 41.5 C95.5 48.5 102 52 108.5 49.2 C111 48 111.5 44.5 109.2 42.5 C107 40.8 103.5 41 100.5 41.8 Z"/>
        <path d="M93.5 34.8 C94.5 26 102 24.5 107.2 32.5 C108 33.8 107.2 35.2 105.5 35.2 H94.8 Z" fill="url(#xm-grad-crimson)"/>
        <g class="santa-hat-tip"><path class="xm-fill-red-hi" d="M95.2 30.2 C89.5 25.5 82.2 26.8 78.2 31.8 C83 30.4 88.2 31.4 92.5 33.8 Z"/><circle class="xm-fill-cream" cx="77.2" cy="32.4" r="3"/></g>
        <rect class="xm-fill-cream" x="92.5" y="33.2" width="15.8" height="3.8" rx="1.9"/>
        <g class="santa-arm">
          <path d="M101 50 L114.5 52.2" stroke="url(#xm-grad-crimson)" stroke-width="6.4" stroke-linecap="round"/>
          <rect class="xm-fill-cream" x="112" y="49" width="4" height="6.8" rx="1.8" transform="rotate(8 114 52.4)"/>
          <circle class="xm-fill-red" cx="118.2" cy="52.4" r="3.4"/>
        </g>
      </g>
      <path d="M48 56 C53 55.6 56 60 57.5 67 L59.5 76 C61 81.5 65.5 85 73 85 H114 C124 85 130 79.5 133 70 L136 59 C137 54 134 53 131.5 56 C126.5 62.5 119 66 109 66 H78 C70 66 64 62 61 56 Z" fill="url(#xm-grad-crimson)"/>
      <path d="M49 56.8 C54 57 57 60.5 58.2 65 C62 69 68 70.5 78 70.5 H109 C120 70.5 128 66.5 133.5 58" stroke="url(#xm-grad-gold)" stroke-width="2.4" stroke-linecap="round" fill="none"/>
      <path class="xm-stroke-gold-hi" d="M72 78 C84 74 96 81 108 76" stroke-width="1.2" stroke-linecap="round" fill="none" opacity="0.65"/>
    </g>
    <g class="reindeer-dasher">
      <path d="M184 63 L178 58.5" stroke="url(#xm-grad-hide)" stroke-width="3.2" stroke-linecap="round"/>
      <g class="reindeer-hind-a"><path d="M190 66 L183 78.5 L176.5 82.5" stroke="url(#xm-grad-hide)" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M196 67 L191.5 81.5 L186.5 86.5" stroke="url(#xm-grad-hide)" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g>
      <g class="reindeer-front-a"><path d="M229 66 L239 76.5 L247 73.5" stroke="url(#xm-grad-hide)" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M224 67.5 L233 80.5 L241.5 82" stroke="url(#xm-grad-hide)" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g>
      <path d="M184 62 C192 56 212 55 224 59.5 C228 53.5 231.5 44.5 235.5 39.2 L245.5 40.5 C247.8 41.5 247.5 44.8 244.5 46 L237.8 47.4 C235.5 53.5 232.5 61.5 228.5 66.8 C220 71.5 198 71.5 187.5 67.2 Z" fill="url(#xm-grad-hide)"/>
      <path d="M234.5 40.2 L230.2 36.8" stroke="url(#xm-grad-hide)" stroke-width="2.4" stroke-linecap="round"/>
      <g class="xm-stroke-gold-hi" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M236.5 39.4 L234.2 30.2 L229.5 27.6"/><path d="M235 33.8 L238.5 30.8"/><path d="M239.5 39.4 L241.8 29.8 L246.2 26.8"/><path d="M241 33.4 L244.2 31.8"/></g>
      <path class="xm-stroke-red-hi" d="M222 57.5 Q227 52 232.5 51.5" stroke-width="3.6" stroke-linecap="round" fill="none"/>
      <circle class="xm-fill-gold-hi" cx="220.5" cy="54.5" r="2.6"/>
    </g>
    <g class="reindeer-rudolph">
      <path d="M278 53 L272 48.5" stroke="url(#xm-grad-hide)" stroke-width="3.2" stroke-linecap="round"/>
      <g class="reindeer-hind-b"><path d="M284 56 L277 68.5 L270.5 72.5" stroke="url(#xm-grad-hide)" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M290 57 L285.5 71.5 L280.5 76.5" stroke="url(#xm-grad-hide)" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g>
      <g class="reindeer-front-b"><path d="M323 56 L333 66.5 L341 63.5" stroke="url(#xm-grad-hide)" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M318 57.5 L327 70.5 L335.5 72" stroke="url(#xm-grad-hide)" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g>
      <path d="M278 52 C286 46 306 45 318 49.5 C322 43.5 325.5 34.5 329.5 29.2 L339.5 30.5 C341.8 31.5 341.5 34.8 338.5 36 L331.8 37.4 C329.5 43.5 326.5 51.5 322.5 56.8 C314 61.5 292 61.5 281.5 57.2 Z" fill="url(#xm-grad-hide)"/>
      <path d="M328.5 30.2 L324.2 26.8" stroke="url(#xm-grad-hide)" stroke-width="2.4" stroke-linecap="round"/>
      <g class="xm-stroke-gold-hi" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M330.5 29.4 L328.2 20.2 L323.5 17.6"/><path d="M329 23.8 L332.5 20.8"/><path d="M333.5 29.4 L335.8 19.8 L340.2 16.8"/><path d="M335 23.4 L338.2 21.8"/></g>
      <path class="xm-stroke-red-hi" d="M316 47.5 Q321 42 326.5 41.5" stroke-width="3.6" stroke-linecap="round" fill="none"/>
      <circle class="xm-fill-gold-hi" cx="314.5" cy="44.5" r="2.6"/>
      <circle class="rudolph-nose-glow" cx="341" cy="32.4" r="9.5" fill="url(#xm-halo-nose)"/>
      <circle class="xm-fill-red-hi" cx="341" cy="32.4" r="3"/><circle class="xm-fill-cream" cx="340.1" cy="31.5" r="0.9"/>
    </g>
  </g>
</svg>`;
    const TREE = `<svg class="home-hero-tree" viewBox="0 0 280 340" width="280" height="340" aria-hidden="true" focusable="false">
  <circle cx="140" cy="48" r="64" fill="url(#xm-halo-star)"/>
  <path d="M140 165 L238 292 Q140 310 42 292 Z" fill="url(#xm-grad-tier)"/><path d="M140 124 L218 232 Q140 248 62 232 Z" fill="url(#xm-grad-tier)"/>
  <path d="M140 88 L194 176 Q140 190 86 176 Z" fill="url(#xm-grad-tier)"/><path d="M140 58 L174 124 Q140 135 106 124 Z" fill="url(#xm-grad-tier)"/>
  <rect class="xm-fill-gold-lo" x="129" y="294" width="22" height="28" rx="4" opacity="0.5"/>
  <g class="xm-fill-gold-hi" opacity="0.7"><circle cx="122" cy="118" r="3"/><circle cx="158" cy="144" r="3.4"/><circle cx="114" cy="176" r="3.2"/><circle cx="168" cy="198" r="4"/><circle cx="136" cy="212" r="2.8"/><circle cx="96" cy="252" r="3.6"/><circle cx="154" cy="258" r="3.5"/><circle cx="192" cy="268" r="3.2"/></g>
  <g class="xm-fill-red-hi" opacity="0.6"><circle cx="152" cy="110" r="2.8"/><circle cx="122" cy="240" r="3.2"/><circle cx="178" cy="232" r="2.8"/></g>
  <path d="M140 26 L145.6 41.2 L162 42 L149.2 52.2 L153.6 68 L140 59 L126.4 68 L130.8 52.2 L118 42 L134.4 41.2 Z" fill="url(#xm-grad-star)"/>
</svg>`;
    const HOLLY_CORNER = `<svg class="home-holly-corner" viewBox="0 0 140 120" width="140" height="120" aria-hidden="true" focusable="false">
  <g class="xm-stroke-green" stroke-width="1.4" stroke-linecap="round" opacity="0.8"><line x1="78" y1="54" x2="112" y2="20"/><line x1="88" y1="44" x2="100" y2="20"/><line x1="94" y1="38" x2="118" y2="30"/><line x1="82" y1="58" x2="124" y2="74"/><line x1="96" y1="63" x2="118" y2="56"/><line x1="102" y1="66" x2="116" y2="82"/></g>
  <path d="M72 52 C60 44 48 44 44 34 C38 38 30 34 22 30 C24 38 18 44 10 46 C20 52 24 60 22 68 C32 62 42 66 48 72 C52 62 62 56 72 52 Z" fill="url(#xm-grad-leaf-a)"/>
  <path class="xm-stroke-green-hi" d="M70 52 Q42 50 18 36" stroke-width="1" fill="none" opacity="0.5"/>
  <path d="M84 58 C88 70 96 76 92 88 C100 90 104 98 106 106 C98 102 90 104 82 108 C80 98 72 94 64 94 C70 84 68 74 64 66 C74 66 80 62 84 58 Z" fill="url(#xm-grad-leaf-b)"/>
  <path class="xm-stroke-green-hi" d="M82 62 Q86 84 100 100" stroke-width="1" fill="none" opacity="0.45"/>
  <path d="M84 50 C92 40 104 38 110 28 C116 36 126 36 134 34 C128 42 128 50 132 58 C122 56 114 62 110 70 C102 62 92 58 84 50 Z" fill="url(#xm-grad-leaf-a)" opacity="0.92"/>
  <g><circle class="xm-fill-red" cx="72" cy="54" r="5.2"/><circle class="xm-fill-cream" cx="70.2" cy="52.2" r="1.4" opacity="0.8"/><circle class="xm-fill-red-hi" cx="80" cy="60" r="4.8"/><circle class="xm-fill-cream" cx="78.4" cy="58.4" r="1.2" opacity="0.8"/><circle class="xm-fill-red" cx="83" cy="50" r="4.4"/><circle class="xm-fill-cream" cx="81.6" cy="48.5" r="1.1" opacity="0.75"/></g>
  <path d="M98 44 L101.8 53.6 L112 54.2 L104 60.8 L106.8 71 L98 65.2 L89.2 71 L92 60.8 L84 54.2 L94.2 53.6 Z" fill="url(#xm-grad-star)"/>
  <path class="xm-fill-gold-hi" d="M56 26 L57.2 29.2 L60.4 30.4 L57.2 31.6 L56 34.8 L54.8 31.6 L51.6 30.4 L54.8 29.2 Z" opacity="0.85"/>
  <circle class="xm-fill-gold-hi" cx="48" cy="84" r="1.6" opacity="0.6"/>
</svg>`;

    /* ---------- the greeting banner ---------- */
    function placeBanner(banner) {
        const birthdayRibbon = document.querySelector('.birthday-ribbon');
        if (birthdayRibbon?.parentNode === document.body) { document.body.insertBefore(banner, birthdayRibbon.nextSibling); return; }
        const navbar = document.querySelector('body > .navbar');
        if (navbar) { navbar.after(banner); return; }
        document.body.prepend(banner);
    }
    function createChristmasScene() {
        const scene = document.createElement('div');
        scene.className = 'christmas-scene';
        scene.setAttribute('aria-hidden', 'true');
        const flight = document.createElement('div');
        flight.className = 'christmas-sleigh-flight';
        flight.append(markup(SANTA));
        const sparkles = document.createElement('div');
        sparkles.className = 'christmas-sparkles';
        for (let index = 0; index < 6; index += 1) {
            const sparkle = document.createElement('span');
            sparkle.className = 'christmas-sparkle';
            sparkles.append(sparkle);
        }
        const snow = document.createElement('div');
        snow.className = 'christmas-ribbon-snow';
        for (let index = 0; index < 8; index += 1) {
            const flake = document.createElement('span');
            flake.className = 'christmas-ribbon-flake';
            flake.style.setProperty('--flake-x', (5 + index * 13) + '%');
            flake.style.setProperty('--flake-size', (2 + index % 3) + 'px');
            flake.style.setProperty('--flake-delay', (-index * .8) + 's');
            snow.append(flake);
        }
        scene.append(flight, sparkles, snow);
        return scene;
    }

    // A small switch so a visitor can stop all motion on the page; the choice is kept in this browser only.
    function createEffectsToggle(includesMusic = false) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'christmas-fx-toggle';
        if (includesMusic) button.dataset.includesMusic = 'true';
        const sync = () => syncBannerToggle(button, includesMusic);
        button.append(markup('<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path class="fx-pause" d="M9 5v14M15 5v14"/><path class="fx-play" d="m9 5 11 7-11 7z"/></svg>'));
        button.addEventListener('click', () => {
            // If either feature is active, pause both; if both are off, resume both.
            const paused = !root.classList.contains('festive-effects-off') || (includesMusic && bannerMusicEnabled);
            root.classList.toggle('festive-effects-off', paused);
            try { localStorage.setItem(FX_KEY, paused ? 'off' : 'on'); } catch { /* the choice just is not remembered */ }
            if (includesMusic) {
                bannerMusicEnabled = !paused;
                // Store before dispatch so a still-loading audio module honors the choice.
                try { localStorage.setItem(MUSIC_KEY, paused ? 'off' : 'on'); } catch {}
                window.dispatchEvent(new CustomEvent('ullms:special-theme-music', { detail: { enabled: !paused } }));
            }
            sync();
            window.dispatchEvent(new CustomEvent('ullms:special-theme-effects', { detail: { enabled: !paused } }));
        });
        sync();
        return button;
    }
    function showChristmasSnowfall(events) {
        document.querySelector('.special-day-atmosphere')?.remove();
        if (!events.some(event => event.id === 'christmas-day') ||
            window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const atmosphere = document.createElement('div');
        atmosphere.className = 'special-day-atmosphere';
        atmosphere.setAttribute('aria-hidden', 'true');
        for (let index = 0; index < 18; index += 1) {
            const flake = document.createElement('span');
            flake.className = 'special-day-snowflake';
            flake.append(markup('<svg viewBox="0 0 36 36" aria-hidden="true" focusable="false"><use href="#xm-flake"/></svg>'));
            flake.style.setProperty('--snow-left', ((index * 37 + 5) % 100) + '%');
            flake.style.setProperty('--snow-size', (11 + (index % 4) * 4) + 'px');
            flake.style.setProperty('--snow-duration', (11 + (index % 7) * 1.5) + 's');
            flake.style.setProperty('--snow-delay', (-((index % 11) * 1.3)) + 's');
            flake.style.setProperty('--snow-drift', ((index % 2 ? 1 : -1) * (14 + (index % 5) * 8)) + 'px');
            atmosphere.append(flake);
        }
        document.body.append(atmosphere);
    }

    // Christmas accents are attached only to existing decorative layers and never insert copy or controls.
    function decorateHome() {
        if (!document.body.classList.contains('public-home-page')) return;
        const visual = document.querySelector('.home-hero-visual');
        if (visual) visual.prepend(mark(markup(TREE)));
        const landing = document.querySelector('.home-landing');
        if (landing) {
            const layer = document.createElement('div');
            layer.className = 'xm-hero-deco';
            layer.setAttribute('aria-hidden', 'true');
            for (let index = 0; index < 6; index += 1) {
                const spark = document.createElement('span');
                spark.className = 'xm-deco-spark';
                layer.append(spark);
            }
            layer.append(markup(FLAKE(26)), markup(FLAKE(20)), markup(FLAKE(30)));
            landing.append(mark(layer));
        }
        document.querySelectorAll('.home-preview-row-icon').forEach((icon, index) => {
            if (ROW_ICONS[index]) icon.prepend(mark(markup(ROW_ICONS[index])));
        });

        const startShell = document.querySelector('.home-start-section .home-shell');
        if (startShell) startShell.append(mark(markup(HOLLY_CORNER)));
    }
    const AVURUDU_ASSET_PATH = '/images/special-days/avurudu-2027/';
    const SPECIAL_DAY_ASSET_ROOT = '/images/special-days/';
    // Kits contribute illustrations, not page templates. All assets are positioned inside existing containers.
    const EVENT_ARTWORK = Object.freeze({
        'new-year': { folder: 'new-year', mark: 'corner-starburst-accent.svg', assets: ['fairy-lights-ribbon.svg', 'radial-sparklines-backdrop.svg', 'corner-starburst-accent.svg'] },
        'thai-pongal': { folder: 'thai-pongal', mark: 'pongal-pot.svg', assets: ['hero.webp', 'pongal-pot.svg', 'paddy-stalk.svg'] },
        'valentines-day': { folder: 'valentines-day', mark: 'book-heart.svg', assets: ['hero.webp', 'friendship-hands.svg', 'kindness-spark.svg'] },
        'womens-day': { folder: 'womens-day', mark: 'parity-emblem.svg', assets: ['hero.webp', 'parity-emblem.svg', 'floral-corner.svg'] },
        vesak: { folder: 'vesak', mark: 'atapattama-lantern.svg', assets: ['vesak-full-moon-backdrop.svg', 'atapattama-lantern.svg', 'lotus-accent-inline.svg'] },
        poson: { folder: 'poson', mark: 'poson-dharmachakra-badge.svg', assets: ['poson-mihintale-moon-backdrop.svg', 'poson-atapattama-lantern.svg', 'poson-lotus-emblem.svg'] },
        asala: { folder: 'poson', mark: 'poson-dharmachakra-badge.svg', assets: ['poson-mihintale-moon-backdrop.svg', 'poson-dharmachakra-badge.svg', 'poson-lotus-emblem.svg'] },
        ramadan: { folder: 'ramadan', mark: 'crescent-moon.svg', assets: ['crescent-moon.svg', 'ramadan-lantern.svg', 'geometric-star.svg'] },
        'maha-shivaratri': { folder: 'maha-shivaratri', mark: 'trishula.svg', assets: ['temple-arch.svg', 'trishula.svg', 'bilva-leaves.svg'] },
        'mens-day': { folder: 'mens-day', mark: 'wellbeing-heart.svg', assets: ['hero.jpg', 'growth-tree.svg', 'community-hands.svg'] },
        deepavali: { folder: 'deepavali', mark: 'diya.svg', assets: ['hero.webp', 'rangoli-mandala.svg', 'diya.svg'] },
        'teachers-day': { folder: 'teachers-day', mark: 'teacher.svg', assets: ['hero.webp', 'knowledge-rays.svg', 'book.svg'] }
    });
    function specialDayImage(eventId, file, className) {
        const config = EVENT_ARTWORK[eventId];
        if (!config || !file) return null;
        const node = document.createElement('img');
        node.src = SPECIAL_DAY_ASSET_ROOT + config.folder + '/' + file;
        node.alt = '';
        node.className = className;
        node.decoding = 'async';
        node.loading = 'eager';
        node.setAttribute('aria-hidden', 'true');
        return mark(node);
    }

    // Fixed-height decorative strip uses only the landing's existing upper padding.
    const POYA_EVENTS = new Set(['vesak', 'poson', 'asala']);
    function decorateEventHome(event) {
        if (!document.body.classList.contains('public-home-page')) return null;
        const config = EVENT_ARTWORK[event.id];
        const visual = document.querySelector('.home-hero-visual');
        const landing = document.querySelector('.home-landing');
        if (!config || !visual || !landing) return null;
        const layer = document.createElement('div');
        layer.className = 'special-day-hero-art special-day-hero-art--' + event.id;
        layer.setAttribute('aria-hidden', 'true');
        const backdrop = specialDayImage(event.id, root.dataset.occasionPremium === 'new-year' ? config.assets[1] : config.assets[0], 'special-day-hero-art__asset special-day-hero-art__asset--1');
        if (backdrop) layer.append(backdrop);
        visual.prepend(mark(layer));
        const strip = document.createElement('div');
        strip.className = 'special-day-top-art special-day-top-art--' + event.id;
        strip.setAttribute('aria-hidden', 'true');
        // Individually recognisable ornaments must not be hidden behind the preview card.
        const matchingLanterns = root.dataset.occasionPremium && ['vesak', 'poson'].includes(event.id);
        const newYear = root.dataset.occasionPremium === 'new-year';
        if (newYear) {
            const fireworks = document.createElement('div'); fireworks.className = 'sd-new-year-fireworks'; fireworks.setAttribute('aria-hidden', 'true');
            [28, 50, 72].forEach((position, index) => { const rocket = document.createElement('span'); rocket.className = 'sd-new-year-rocket sd-new-year-rocket--' + (index + 1); rocket.style.setProperty('--sd-firework-x', position + '%'); rocket.style.setProperty('--sd-firework-delay', (-index * 1.8) + 's'); fireworks.append(rocket); });
            strip.append(fireworks);
        }
        const left = specialDayImage(event.id, newYear ? config.assets[2] : config.assets[1], 'special-day-top-ornament special-day-top-ornament--left');
        const right = specialDayImage(event.id, matchingLanterns ? config.assets[1] : config.assets[2], 'special-day-top-ornament special-day-top-ornament--right');
        if (left) strip.append(left);
        if (event.id === 'thai-pongal') {
            const steam = document.createElement('span');
            steam.className = 'sd-pongal-steam';
            steam.setAttribute('aria-hidden', 'true');
            strip.append(steam);
        }
        if (right) strip.append(right);
        if (matchingLanterns) {
            const lotus = specialDayImage(event.id, config.assets[2], 'special-day-top-ornament special-day-top-ornament--center');
            if (lotus) strip.append(lotus);
        }
        if (POYA_EVENTS.has(event.id) && !root.dataset.occasionPremium) {
            const moon = specialDayImage(event.id, config.assets[0], 'special-day-top-ornament special-day-top-ornament--moon');
            if (moon) strip.append(moon);
        }
        landing.prepend(mark(strip));
        return strip;
    }

    function showSpecialDayAtmosphere(event, host) {
        if (!event || !host || POYA_EVENTS.has(event.id)) return;
        const field = document.createElement('div');
        field.className = 'special-day-particle-field special-day-particle-field--' + event.id;
        field.setAttribute('aria-hidden', 'true');
        for (let index = 0; index < 6; index += 1) {
            const particle = document.createElement('span');
            particle.className = 'special-day-particle';
            particle.style.setProperty('--sd-left', ((index * 37 + 8) % 100) + '%');
            particle.style.setProperty('--sd-size', (3 + (index % 3) * 2) + 'px');
            particle.style.setProperty('--sd-duration', (9 + index * 2) + 's');
            particle.style.setProperty('--sd-delay', (-(index * 1.2)) + 's');
            particle.style.setProperty('--sd-drift', ((index % 2 ? 1 : -1) * (12 + (index % 5) * 7)) + 'px');
            field.append(particle);
        }
        host.append(mark(field));
    }
    function avuruduImage(file, className) {
        const node = document.createElement('img');
        node.src = AVURUDU_ASSET_PATH + file;
        node.alt = '';
        node.className = className;
        node.decoding = 'async';
        node.setAttribute('aria-hidden', 'true');
        return mark(node);
    }
    // The lamp body remains original local artwork; the live flame is a lightweight CSS layer.
    function avuruduPahana(className) {
        const wrap = document.createElement('span');
        wrap.className = 'avurudu-pahana-wrap ' + className;
        wrap.setAttribute('aria-hidden', 'true');
        const lamp = avuruduImage('pahana-oil-lamp.svg', 'avurudu-pahana-lamp-art');
        const flame = document.createElement('span');
        flame.className = 'avurudu-pahana-flame';
        flame.setAttribute('aria-hidden', 'true');
        wrap.append(lamp, flame);
        return mark(wrap);
    }
    // The approved V4 artwork is a local SVG sprite, lazy-loaded only on the active/preview homepage.
    // Each scene is cloned once as an inline SVG so shared CSS can pause every articulated part.
    const AVURUDU_STUDIO_VIEWS = {
        bird: [220, 8, 465, 415],
        swing: [296, 0, 370, 465],
        raban: [100, 45, 700, 395],
        tug: [90, 140, 720, 280],
        food: [95, 38, 710, 390],
        sunrise: [275, 75, 350, 335]
    };
    const AVURUDU_STUDIO_EFFECTS = [...Object.keys(AVURUDU_STUDIO_VIEWS), 'petals', 'glow'];
    const SVG_NS = 'http://www.w3.org/2000/svg';

    function getAvuruduStudio() {
        if (!avuruduStudioReady) {
            const version = encodeURIComponent(root.dataset.appVersion || 'dev');
            avuruduStudioReady = Promise.all([
                fetch(AVURUDU_ASSET_PATH + 'avurudu-studio.svg?v=' + version, { credentials: 'same-origin' })
                    .then(response => {
                        if (!response.ok) throw new Error('Avurudu artwork unavailable');
                        return response.text();
                    }).then(source => {
                        const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
                        if (svg.localName !== 'svg' || svg.namespaceURI !== SVG_NS ||
                            !svg.querySelector('defs') || svg.querySelector('parsererror,script,foreignObject') ||
                            !Object.keys(AVURUDU_STUDIO_VIEWS).every(id => svg.querySelector('[data-avurudu-scene="' + id + '"]'))) {
                            throw new Error('Invalid Avurudu artwork');
                        }
                        return svg;
                    }),
                loadStylesheet('/css/avurudu-studio-motion.css', 'avurudu-studio')
            ]).then(([art, styles]) => styles ? art : null).catch(() => null);
        }
        return avuruduStudioReady;
    }
    function avuruduStudioArtwork(art, id) {
        const scene = art.querySelector('[data-avurudu-scene="' + id + '"]');
        const [x, y, width, height] = AVURUDU_STUDIO_VIEWS[id];
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'avurudu-studio-art avurudu-studio-' + id + (id === 'bird' ? ' avurudu-flight-bird' : ''));
        svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        // Keep a zero-origin coordinate system for the sampled SVG transform animations.
        const crop = document.createElementNS(SVG_NS, 'g');
        crop.setAttribute('transform', 'translate(' + -x + ' ' + -y + ')');
        crop.append(document.importNode(scene, true));
        svg.append(crop);
        return mark(svg);
    }
    function avuruduStudioDefinitions(art) {
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'avurudu-studio-defs');
        svg.setAttribute('width', '0');
        svg.setAttribute('height', '0');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        svg.append(document.importNode(art.querySelector('defs'), true));
        return mark(svg);
    }

    function showAvuruduPetals(ornaments) {
        const field = document.createElement('div');
        field.className = 'avurudu-atmosphere avurudu-petal-field';
        field.setAttribute('aria-hidden', 'true');
        for (let index = 0; index < 6; index += 1) {
            const petal = document.createElement('span');
            petal.className = 'avurudu-petal';
            petal.style.setProperty('--av-left', [2, 5, 8, 91, 95, 98][index] + '%');
            petal.style.setProperty('--av-duration', (12 + index * 1.7) + 's');
            petal.style.setProperty('--av-delay', (-index * 3.7) + 's');
            petal.style.setProperty('--av-drift', (index < 3 ? 15 : -15) + 'px');
            field.append(petal);
        }
        ornaments.append(mark(field));
    }
    // The supplied Avurudu kit contributes only non-flow artwork inside existing ULLMS regions.
    function decorateAvuruduHome(studio, enabled) {
        if (!document.body.classList.contains('public-home-page')) return;
        const landing = document.querySelector('.home-landing');
        if (landing) {
            const layer = document.createElement('div');
            layer.className = 'avurudu-home-ornaments' + (enabled.has('glow') ? ' avurudu-glow-on' : '');
            layer.setAttribute('aria-hidden', 'true');
            layer.append(
                avuruduImage('fairy-string-lights.svg', 'avurudu-fairy-lights'),
                avuruduImage('erabadu-blossom-left.svg', 'avurudu-erabadu avurudu-erabadu--left'),
                avuruduImage('erabadu-blossom-right.svg', 'avurudu-erabadu avurudu-erabadu--right'),
                avuruduImage('kit-betel-leaf-garland.svg', 'avurudu-betel-garland')
            );
            if (studio) {
                layer.append(avuruduStudioDefinitions(studio));
                for (const id of ['sunrise', 'bird', 'swing', 'raban']) {
                    if (enabled.has(id)) layer.append(avuruduStudioArtwork(studio, id));
                }
            } else if (enabled.has('bird')) {
                layer.append(avuruduImage('kit-koha-bird.svg', 'avurudu-flight-bird'));
            }
            if (enabled.has('petals')) showAvuruduPetals(layer);
            landing.prepend(mark(layer));
        }

        const visual = document.querySelector('.home-hero-visual');
        if (visual) {
            const art = document.createElement('div');
            art.className = 'avurudu-hero-art';
            art.setAttribute('aria-hidden', 'true');
            // Graceful fallback when the V4 sprite or its animation stylesheet cannot load.
            if (!studio) {
                if (enabled.has('sunrise')) art.append(avuruduImage('kit-avurudu-sunrise.svg', 'avurudu-hero-art__asset avurudu-hero-art__sunrise'));
                if (enabled.has('swing')) art.append(avuruduImage('kit-village-swing.svg', 'avurudu-hero-art__asset avurudu-hero-art__swing'));
                if (enabled.has('raban')) art.append(avuruduImage('kit-raban.svg', 'avurudu-hero-art__asset avurudu-hero-art__raban'));
            }
            art.append(avuruduPahana('avurudu-hero-art__pahana'));
            visual.prepend(mark(art));
        }
        const intro = document.querySelector('.home-intro-section');
        if (intro) intro.prepend(avuruduImage('kolam-divider.svg', 'avurudu-kolam-divider'));
        const features = document.querySelector('.home-features-section');
        if (landing && studio && features && enabled.has('tug')) features.append(avuruduStudioArtwork(studio, 'tug'));
        const start = document.querySelector('.home-start-section');
        if (landing && studio && start && enabled.has('food')) start.append(avuruduStudioArtwork(studio, 'food'));

        const cta = document.querySelector('.home-start-card');
        if (cta) cta.append(avuruduImage('erabadu-blossom-right.svg', 'avurudu-cta-erabadu'));
    }
    function newYearProgress(target) {
        const targetDate = new Date(target);
        const year = Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Colombo', year: 'numeric' }).format(targetDate));
        const start = new Date(Date.UTC(year - 1, 0, 1));
        const end = new Date(Date.UTC(year, 0, 1));
        const progress = document.createElement('div');
        progress.className = 'ny-year-progress';
        progress.setAttribute('role', 'group');
        progress.setAttribute('aria-label', '2026 to ' + year + ' year progress, divided into 360 steps');
        const track = document.createElement('div');
        track.className = 'ny-year-progress__track';
        const fill = document.createElement('span');
        fill.className = 'ny-year-progress__fill';
        const earth = document.createElement('span');
        earth.className = 'ny-year-progress__earth';
        earth.setAttribute('aria-hidden', 'true');
        earth.textContent = '🌍';
        track.append(fill, earth);
        const from = document.createElement('span');
        from.className = 'ny-year-progress__year ny-year-progress__year--from';
        from.textContent = String(year - 1);
        const to = document.createElement('span');
        to.className = 'ny-year-progress__year ny-year-progress__year--to';
        to.textContent = String(year);
        progress.append(from, track, to);
        function refresh() {
            const now = Date.now() + serverOffset;
            const ratio = Math.max(0, Math.min(1, (now - start.getTime()) / (end.getTime() - start.getTime())));
            const steps = Math.min(360, Math.floor(ratio * 360));
            fill.style.width = (ratio * 100) + '%';
            earth.style.left = (ratio * 100) + '%';
            progress.style.setProperty('--ny-year-steps', String(steps));
            progress.setAttribute('aria-label', (year - 1) + ' to ' + year + ': ' + steps + ' of 360 steps completed');
        }
        refresh();
        return { element: progress, refresh };
    }

    function newYearCountdown(target, edition = false) {
        const node = document.createElement('div');
        node.className = 'special-day-countdown';
        node.setAttribute('role', 'timer');
        const year = Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Colombo', year: 'numeric' }).format(new Date(target)));
        let cells = null;
        let arrived = false;
        function renderCelebration() {
            // A banner built after midnight calls this twice: the heading only exists once the timer is inside the banner.
            if (arrived && !node.parentElement) return;
            arrived = true;
            node.classList.add('ny-arrived');
            node.setAttribute('role', 'group');
            node.setAttribute('aria-label', 'Happy New Year ' + year);
            const inner = node.parentElement;
            // Year progression is a pre-New-Year journey only; remove it at the year boundary.
            inner?.querySelector('.ny-year-progress')?.remove();
            const heading = inner?.querySelector('.special-day-title');
            if (heading) heading.textContent = 'Happy New Year ' + year;
            const bannerMessage = inner?.querySelector('.special-day-message');
            if (bannerMessage) bannerMessage.textContent = 'May the year ahead bring new ideas, steady progress and success.';
            const copy = inner?.querySelector('.special-day-copy');
            if (copy && !copy.querySelector('.ny-arrival-note')) {
                const note = document.createElement('span');
                note.className = 'ny-arrival-note';
                note.textContent = 'NEW BEGINNINGS  ·  NEW OPPORTUNITIES  ·  ENDLESS POSSIBILITIES';
                copy.append(note);
            }
            inner?.classList.remove('has-countdown');
            inner?.classList.add('has-arrived');
            // The banner heading and message are the arrival celebration. Remove the timer card
            // entirely to avoid repeating the year and greeting in a second boxed component.
            node.remove();
        }
        if (edition) {
            cells = ['Days', 'Hours', 'Minutes', 'Seconds'].map(label => {
                const cell = document.createElement('span');
                cell.className = 'ny-time-unit';
                cell.setAttribute('aria-hidden', 'true');
                const value = document.createElement('strong');
                const caption = document.createElement('small');
                caption.textContent = label;
                cell.append(value, caption);
                node.append(cell);
                return value;
            });
        }
        // Admin-only preview action: render the post-midnight banner without changing the real schedule.
        node.addEventListener('ny-preview-arrival', renderCelebration);
        function update(initial = false) {
            if (!initial && document.visibilityState === 'hidden') return;
            const remaining = Math.max(0, Math.ceil((target - Date.now() - serverOffset) / 1000));
            const days = Math.floor(remaining / 86400), hours = Math.floor(remaining / 3600) % 24, mins = Math.floor(remaining / 60) % 60, secs = remaining % 60;
            const pad = n => String(n).padStart(2, '0');
            if (remaining && cells && !arrived) {
                [days, hours, mins, secs].forEach((value, i) => {
                    const next = pad(value);
                    if (cells[i].textContent !== next) cells[i].textContent = next;
                });
            } else if (!remaining) {
                renderCelebration();
            } else if (!cells) {
                node.textContent = (days ? days + 'd ' : '') + pad(hours) + ':' + pad(mins) + ':' + pad(secs);
            }
            if (remaining) node.setAttribute('aria-label', days + ' days, ' + hours + ' hours, ' + mins + ' minutes, ' + secs + ' seconds until New Year ' + year);
            if (!remaining) {
                clearInterval(countdownTimer);
                if (!initial) node.dispatchEvent(new Event('ny-midnight'));
            }
            return remaining > 0;
        }
        if (update(true)) countdownTimer = setInterval(update, 1000);
        return node;
    }
    function buildBanner(safe, featured, isChristmas, isAvurudu, newYearEdition = false) {
        const banner = document.createElement('section');
        banner.className = 'special-day-banner' +
            (isChristmas ? ' is-christmas' : '') +
            (isAvurudu ? ' is-avurudu' : '');
        banner.dataset.eventTheme = featured.id;
        banner.classList.toggle('ny-edition', newYearEdition);
        banner.classList.toggle('ny-edition--home', newYearEdition && document.body.classList.contains('public-home-page'));
        banner.setAttribute('aria-label', isAvurudu ? 'Sinhala and Tamil New Year greeting' :
            isChristmas ? 'Christmas greeting' : 'Special-day greeting');
        const inner = document.createElement('div');
        inner.className = 'special-day-banner__inner';
        const copy = document.createElement('span');
        copy.className = 'special-day-copy';
        const heading = document.createElement('strong');
        heading.className = 'special-day-title';
        heading.textContent = safe.map(event =>
            event.id === 'christmas-day' ? 'Merry Christmas' : event.id === 'new-year' ? 'New Year ' + (Number.isFinite(event.countdownAt) ? new Intl.DateTimeFormat('en', {timeZone: 'Asia/Colombo', year: 'numeric'}).format(new Date(event.countdownAt)) : today.slice(0,4)) : event.label
        ).join(' · ');
        const message = document.createElement('span');
        message.className = 'special-day-message';
        message.textContent = isAvurudu
            ? 'සුභ අලුත් අවුරුද්දක් වේවා! · இனிய புத்தாண்டு நல்வாழ்த்துக்கள்!'
            : safe.map(event => event.id === 'new-year'
                ? 'A fresh start is just around the corner. Let’s welcome the year together.'
                : event.message).join(' ');
        copy.append(heading, message);

        const markEl = document.createElement('span');
        markEl.className = 'special-day-mark';
        markEl.setAttribute('aria-hidden', 'true');
        const artwork = EVENT_ARTWORK[featured.id];
        if (isChristmas) {
            markEl.append(markup(MINI_TREE));
            banner.append(createChristmasScene(), garland('left'), garland('right'));
        } else if (isAvurudu) {
            markEl.append(avuruduPahana('avurudu-mark-icon'));
            banner.prepend(avuruduImage('fairy-string-lights.svg', 'avurudu-ribbon-lights'));
        } else if (artwork?.mark) {
            const icon = specialDayImage(featured.id, artwork.mark, 'special-day-mark-art');
            if (icon) markEl.append(icon);
            else markEl.textContent = featured.icon;
        } else {
            markEl.textContent = featured.icon;
        }
        inner.append(markEl, copy);
        const newYearEvent = safe.find(event => event.id === 'new-year' && Number.isFinite(event.countdownAt));
        if (newYearEvent) {
            inner.classList.add('has-countdown');
            const yearProgress = newYearProgress(newYearEvent.countdownAt);
            const newYearStatus = newYearCountdown(newYearEvent.countdownAt, newYearEdition);
            inner.append(yearProgress.element, newYearStatus);
            if (newYearStatus.classList.contains('ny-arrived')) {
                // Midnight had already passed when the page loaded: show the greeting now.
                newYearStatus.dispatchEvent(new Event('ny-preview-arrival'));
            } else {
                const progressTimer = setInterval(() => {
                    if (!yearProgress.element.isConnected) { clearInterval(progressTimer); return; }
                    yearProgress.refresh();
                }, 60000);
            }
        }
        inner.append(createEffectsToggle(newYearEdition));
        banner.append(inner);
        return banner;
    }
    async function showEffects(events) {
        if (!Array.isArray(events) || !events.length) { removeEffects(); return; }
        const safe = events.filter(event =>
            event && /^[a-z0-9-]{2,50}$/.test(event.id) &&
            typeof event.label === 'string' && typeof event.icon === 'string' &&
            typeof event.message === 'string'
        );
        if (!safe.length) { removeEffects(); return; }
        const featured = safe.find(event => EVENT_ARTWORK[event.id]) || safe[0];
        const isChristmas = safe.some(event => event.id === 'christmas-day');
        const isAvurudu = safe.some(event => event.id === 'sinhala-tamil-new-year');
        if (!(await loadStyles(isAvurudu))) return;
        const premium = !isChristmas && !isAvurudu && PREMIUM_OCCASIONS.has(featured.id);
        if (premium && !occasionStylesReady) occasionStylesReady = loadStylesheet('/css/special-day-occasion-premium.css', 'occasion-premium');
        const premiumReady = premium && await occasionStylesReady;
        const newYearEdition = premiumReady && featured.id === 'new-year' &&
            /^\/(?:(?:about|services|contact|compare|account(?:\/[^?#]*)?)\/?)?$/.test(location.pathname) &&
            await loadStylesheet('/css/new-year-experience.css', 'new-year-experience');
        const avuruduEvent = safe.find(event => event.id === 'sinhala-tamil-new-year');
        const enabledAvuruduEffects = new Set(Array.isArray(avuruduEvent?.effects)
            ? AVURUDU_STUDIO_EFFECTS.filter(id => avuruduEvent.effects.includes(id))
            : AVURUDU_STUDIO_EFFECTS);
        const studio = isAvurudu && document.body.classList.contains('public-home-page')
            ? await getAvuruduStudio() : null;
        removeEffects();

        root.dataset.specialDay = safe.map(event => event.id).join(' ');
        // Use the same featured occasion as the banner; clearing the event restores the base hero.
        root.dataset.studentHeroEvent = isChristmas ? 'christmas-day' : isAvurudu ? 'sinhala-tamil-new-year' : featured.id;
        if (premiumReady) root.dataset.occasionPremium = featured.id;
        if (newYearEdition) root.dataset.nyEdition = 'true';
        root.classList.toggle('festive-effects-off', effectsPaused());
        root.classList.toggle('avurudu-document-hidden', document.visibilityState === 'hidden');
        if (new URLSearchParams(window.location.search).get('ullmsThemePreview')) {
            root.dataset.specialDayPreview = 'admin';
        }
        if (isChristmas) {
            document.body.append(mark(markup(SPRITE)));
            showChristmasSnowfall(safe);
        }
        if (isAvurudu) {
            decorateAvuruduHome(studio, enabledAvuruduEffects);
        }
        const banner = buildBanner(safe, featured, isChristmas, isAvurudu, newYearEdition);
        placeBanner(banner);
        if (isChristmas) decorateHome();
        if (!isChristmas && !isAvurudu && !newYearEdition) {
            const strip = decorateEventHome(featured);
            showSpecialDayAtmosphere(featured, strip || banner);
        }
        if (newYearEdition) {
            import('/js/new-year-experience.js?v=' + encodeURIComponent(root.dataset.appVersion || 'dev')).then(module => {
                if (banner.isConnected) module.mountNewYearExperience(featured, root.dataset.specialDayPreview === 'admin', banner, () => Date.now() + serverOffset);
            }).catch(() => {}); // The static greeting, photograph and clock still work.
        }
    }

    async function getEvents() {
        const previewEvent = new URLSearchParams(window.location.search).get('ullmsThemePreview');
        if (previewEvent) {
            const previewAll = new URLSearchParams(window.location.search).get('ullmsPreviewAll') === '1';
            const previewResponse = await fetch('/team/admin/api/special-day-preview?event=' + encodeURIComponent(previewEvent) + (previewAll ? '&all=1' : ''), {
                credentials: 'same-origin',
                headers: { Accept: 'application/json' },
                cache: 'no-store'
            });
            if (!previewResponse.ok) throw new Error('An authenticated Admin session is required for this preview.');
            const previewData = await previewResponse.json();
            if (previewData?.preview !== true || !Array.isArray(previewData.events) ||
                previewData.events.length !== 1 || previewData.events[0]?.id !== previewEvent) {
                throw new Error('The requested Admin theme preview is unavailable.');
            }
            if (!document.title.startsWith('Admin preview · ')) document.title = 'Admin preview · ' + document.title;
            return previewData.events;
        }
        today = localToday();
        const cached = read();
        if (cached && cached.day === today && Date.now() - Number(cached.at || 0) < CACHE_MS &&
            cached.timeline === 1 && Array.isArray(cached.events) &&
            (!cached.nextChangeAt || Date.now() + (cached.serverOffset || 0) < cached.nextChangeAt)) {
            serverOffset = cached.serverOffset || 0; nextChangeAt = cached.nextChangeAt || 0;
            return cached.events;
        }
        const response = await fetch('/api/special-days', {
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
            cache: 'no-store'
        });
        if (!response.ok) throw new Error('Special-day calendar is unavailable.');
        const data = await response.json();
        const events = Array.isArray(data.events) ? data.events : [];
        serverOffset = Number.isFinite(data.serverTime) ? data.serverTime - Date.now() : 0;
        nextChangeAt = Number(data.nextChangeAt) || 0;
        write({ day: today, at: Date.now(), events, nextChangeAt, serverOffset, timeline: 1 });
        return events;
    }
    const previewRequested = new URLSearchParams(window.location.search).get('ullmsThemePreview');
    async function refreshCalendar() {
        if (refreshing || document.visibilityState === 'hidden') return;
        refreshing = true;
        try {
            const events = await getEvents();
            const key = JSON.stringify(events);
            if (key !== eventsKey) { await showEffects(events); eventsKey = key; }
        } catch {
            if (previewRequested) return;
            // Do not display stale decorations beyond their verified end.
            const cached = read();
            const current = Date.now() + serverOffset;
            const events = cached?.timeline === 1 && cached.day === today && Array.isArray(cached.events)
                ? cached.events.filter(event => Number.isFinite(event.endsAt) && current < event.endsAt && current >= event.startsAt) : [];
            const key = JSON.stringify(events);
            if (key !== eventsKey) { await showEffects(events); eventsKey = key; }
            nextChangeAt = 0;
        } finally {
            refreshing = false;
            if (!previewRequested && document.visibilityState !== 'hidden') {
                clearTimeout(refreshTimer);
                const cached = read();
                const ttl = cached?.at ? CACHE_MS - (Date.now() - cached.at) : CACHE_MS;
                refreshTimer = setTimeout(refreshCalendar, Math.max(1000, Math.min(ttl > 0 ? ttl : 60000, nextChangeAt ? nextChangeAt - Date.now() - serverOffset + 150 : CACHE_MS)));
            }
        }
    }
    refreshCalendar();
    document.addEventListener('visibilitychange', () => {
        root.classList.toggle('avurudu-document-hidden', document.visibilityState === 'hidden');
        clearTimeout(refreshTimer);
        if (!previewRequested) refreshCalendar();
        else if (!eventsKey) refreshCalendar();
    });
})();
