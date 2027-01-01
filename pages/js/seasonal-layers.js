window.ullmsSeasonalLayers = (() => {
    const root = document.documentElement;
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
    window.addEventListener('ullms:special-theme-effects', () => {
        const paused = root.classList.contains('festive-effects-off');
        if (paused) stopThemeAudioGlow();
        else if (themeAudioElement && !themeAudioElement.paused) startThemeAudioGlow(themeAudioElement);
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') stopThemeAudioGlow();
        else if (themeAudioElement && !themeAudioElement.paused && root.dataset.specialDay) startThemeAudioGlow(themeAudioElement);
    });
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

    const MINI_TREE = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
  <polygon class="xm-fill-green-hi" points="12,3 7,10 17,10"/><polygon class="xm-fill-green" points="12,7.5 5.5,15.5 18.5,15.5"/>
  <polygon class="xm-fill-green xm-stroke-green-hi" stroke-width="0.6" points="12,12.5 4.2,20 19.8,20"/>
  <rect class="xm-fill-gold-lo" x="10.6" y="20" width="2.8" height="2.6" rx="0.5"/><circle class="xm-fill-gold-hi" cx="12" cy="2.6" r="1.2"/></svg>`;
    const FLAKE = size => `<svg class="xm-deco-flake" viewBox="0 0 36 36" width="${size}" height="${size}" aria-hidden="true" focusable="false"><use href="#xm-flake"/></svg>`;
    const ROW_ICONS = [
        // bauble
        '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="14.2" r="6.6"/><path d="M10 7.6h4M12 7.6V4.4"/><path d="M8.7 13.4c.6-1.9 2-3.1 3.5-3.3"/></svg>',
        // tree
        '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3 7.2 10h2.6L5.5 16h13l-4.3-6h2.6L12 3Z"/><path d="M12 16v4.5"/></svg>',
        // bell
        '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 16.5v-5.2a6 6 0 0 1 12 0v5.2l1.6 2H4.4l1.6-2Z"/><path d="M10 21a2 2 0 0 0 4 0"/><path d="M12 3.4V5.3"/></svg>'
    ];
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

    return { stopThemeAudioGlow, SPRITE, MINI_TREE, FLAKE, ROW_ICONS, SANTA, TREE, HOLLY_CORNER };
})();
