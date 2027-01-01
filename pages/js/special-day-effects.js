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

    const { stopThemeAudioGlow, SPRITE, FLAKE, ROW_ICONS, SANTA, TREE, HOLLY_CORNER } = window.ullmsSeasonalLayers || {};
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
    window.addEventListener('ullms:special-theme-effects', syncBannerToggles);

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
        stopThemeAudioGlow?.();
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
    const MINI_TREE = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
  <polygon class="xm-fill-green-hi" points="12,3 7,10 17,10"/><polygon class="xm-fill-green" points="12,7.5 5.5,15.5 18.5,15.5"/>
  <polygon class="xm-fill-green xm-stroke-green-hi" stroke-width="0.6" points="12,12.5 4.2,20 19.8,20"/>
  <rect class="xm-fill-gold-lo" x="10.6" y="20" width="2.8" height="2.6" rx="0.5"/><circle class="xm-fill-gold-hi" cx="12" cy="2.6" r="1.2"/></svg>`;
    // A small, self-contained sleigh keeps the banner usable if the optional artwork fails to load.
    const SIMPLE_SLEIGH = `<svg viewBox="0 0 120 64" aria-hidden="true" focusable="false">
        <path class="xm-fill-red-hi" d="M15 12h21l8 17h41l13-12-9 25H30Z"/>
        <path class="xm-stroke-gold-hi" d="M37 42v11m41-11v11M16 53h75q15 0 15-12" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
    </svg>`;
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
        flight.append(markup(SANTA || SIMPLE_SLEIGH));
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
        if (isChristmas && SPRITE) {
            document.body.append(mark(markup(SPRITE)));
            showChristmasSnowfall(safe);
        }
        if (isAvurudu) {
            decorateAvuruduHome(studio, enabledAvuruduEffects);
        }
        const banner = buildBanner(safe, featured, isChristmas, isAvurudu, newYearEdition);
        placeBanner(banner);
        if (isChristmas && SPRITE) decorateHome();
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
