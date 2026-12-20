// Public/student special-day banner and seasonal effects.
// Calendar dates come from the public API; decorative effects are rendered locally and never alter the saved theme.
(() => {
    const KEY = 'ullms-special-days-v6';
    const CACHE_MS = 15 * 60 * 1000;
    const root = document.documentElement;
    const todayParts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date());
    const todayValues = Object.fromEntries(todayParts.map(part => [part.type, part.value]));
    const today = todayValues.year + '-' + todayValues.month + '-' + todayValues.day;
    const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
    const write = value => { try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* effects work without storage */ } };

    function loadStyles() {
        if (document.querySelector('link[data-special-day-styles]')) return;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = '/css/special-day-effects.css?v=' + encodeURIComponent(root.dataset.appVersion || 'dev') + '&r=5';
        link.dataset.specialDayStyles = '1';
        document.head.append(link);
    }

    function removeEffects() {
        delete root.dataset.specialDay;
        document.querySelector('.special-day-banner')?.remove();
        document.querySelector('.special-day-atmosphere')?.remove();
    }

    function showChristmasSnowfall(events) {
        document.querySelector('.special-day-atmosphere')?.remove();
        if (!events.some(event => event.id === 'christmas-day') ||
            window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        const atmosphere = document.createElement('div');
        atmosphere.className = 'special-day-atmosphere';
        atmosphere.setAttribute('aria-hidden', 'true');
        const symbols = ['❄', '❅', '❆', '✧'];
        for (let index = 0; index < 22; index += 1) {
            const flake = document.createElement('span');
            flake.className = 'special-day-snowflake';
            flake.textContent = symbols[index % symbols.length];
            flake.style.setProperty('--snow-left', ((index * 37) % 100) + '%');
            flake.style.setProperty('--snow-size', (10 + (index % 4) * 4) + 'px');
            flake.style.setProperty('--snow-duration', (9 + (index % 7) * 1.25) + 's');
            flake.style.setProperty('--snow-delay', (-((index % 11) * 1.1)) + 's');
            flake.style.setProperty('--snow-drift', ((index % 2 ? 1 : -1) * (14 + (index % 5) * 8)) + 'px');
            atmosphere.append(flake);
        }
        document.body.append(atmosphere);
    }

    function createChristmasScene() {
        const scene = document.createElement('div');
        scene.className = 'christmas-scene';
        scene.setAttribute('aria-hidden', 'true');

        const lights = document.createElement('div');
        lights.className = 'christmas-lights';
        const wire = document.createElement('span');
        wire.className = 'christmas-light-wire';
        lights.append(wire);
        const lightTypes = ['is-red', 'is-gold', 'is-green', 'is-blue'];
        for (let index = 0; index < 14; index += 1) {
            const light = document.createElement('span');
            light.className = 'christmas-light ' + lightTypes[index % lightTypes.length];
            light.style.setProperty('--light-delay', (index * -0.19) + 's');
            light.style.setProperty('--light-left', (2 + (index / 13) * 96) + '%');
            lights.append(light);
        }

        const flight = document.createElement('div');
        flight.className = 'christmas-sleigh-flight';
        const reindeer = document.createElement('span');
        reindeer.className = 'christmas-reindeer';
        reindeer.textContent = '🦌🦌';
        const santa = document.createElement('span');
        santa.className = 'christmas-santa';
        santa.textContent = '🎅';
        const sleigh = document.createElement('span');
        sleigh.className = 'christmas-sleigh';
        sleigh.textContent = '🛷';
        flight.append(reindeer, santa, sleigh);

        const sparkles = document.createElement('div');
        sparkles.className = 'christmas-sparkles';
        const sparklePositions = [
            ['9%', '48%', '0s'], ['22%', '67%', '.8s'], ['43%', '42%', '1.4s'],
            ['68%', '60%', '.45s'], ['84%', '38%', '1.1s'], ['94%', '70%', '.2s']
        ];
        for (const [left, top, delay] of sparklePositions) {
            const sparkle = document.createElement('span');
            sparkle.className = 'christmas-sparkle';
            sparkle.textContent = '✦';
            sparkle.style.setProperty('--sparkle-left', left);
            sparkle.style.setProperty('--sparkle-top', top);
            sparkle.style.setProperty('--sparkle-delay', delay);
            sparkles.append(sparkle);
        }

        const bannerSnow = document.createElement('div');
        bannerSnow.className = 'christmas-banner-snow';
        const snowSymbols = ['❄', '❅', '❆', '✧', '·'];
        for (let index = 0; index < 26; index += 1) {
            const flake = document.createElement('span');
            flake.className = 'christmas-banner-snowflake';
            flake.textContent = snowSymbols[index % snowSymbols.length];
            flake.style.setProperty('--banner-snow-left', ((index * 37 + 7) % 100) + '%');
            flake.style.setProperty('--banner-snow-size', (6 + (index % 4) * 2) + 'px');
            flake.style.setProperty('--banner-snow-duration', (2.8 + (index % 7) * .72) + 's');
            flake.style.setProperty('--banner-snow-delay', (-((index % 13) * .47)) + 's');
            flake.style.setProperty('--banner-snow-drift', ((index % 2 ? 1 : -1) * (8 + (index % 5) * 4)) + 'px');
            bannerSnow.append(flake);
        }

        const snowDrift = document.createElement('div');
        snowDrift.className = 'christmas-snow-drift';
        scene.append(lights, flight, sparkles, bannerSnow, snowDrift);
        return scene;
    }

    function showEffects(events) {
        if (!Array.isArray(events) || !events.length) { removeEffects(); return; }
        const safe = events.filter(event =>
            event && /^[a-z0-9-]{2,50}$/.test(event.id) &&
            typeof event.label === 'string' && typeof event.icon === 'string' &&
            typeof event.message === 'string'
        );
        if (!safe.length) { removeEffects(); return; }

        const isChristmas = safe.some(event => event.id === 'christmas-day');
        root.dataset.specialDay = safe.map(event => event.id).join(' ');
        showChristmasSnowfall(safe);
        loadStyles();
        document.querySelector('.special-day-banner')?.remove();

        const banner = document.createElement('aside');
        banner.className = 'special-day-banner' + (isChristmas ? ' is-christmas' : '');
        banner.setAttribute('role', 'status');
        banner.setAttribute('aria-label', 'Special-day greeting');

        const inner = document.createElement('div');
        inner.className = 'special-day-banner__inner';

        const mark = document.createElement('span');
        mark.className = 'special-day-mark';
        mark.setAttribute('aria-hidden', 'true');
        mark.textContent = safe.slice(0, 3).map(event => event.icon).join(' ');

        const copy = document.createElement('span');
        copy.className = 'special-day-copy';

        if (isChristmas) {
            const kicker = document.createElement('span');
            kicker.className = 'special-day-kicker';
            kicker.textContent = 'THE SEASON OF JOY';
            copy.append(kicker);
        }

        const heading = document.createElement('strong');
        heading.className = 'special-day-title';
        heading.textContent = safe.map(event =>
            event.id === 'christmas-day' ? 'Merry Christmas' : event.label
        ).join(' · ');

        const message = document.createElement('span');
        message.className = 'special-day-message';
        message.textContent = safe.map(event => event.message).join(' ');

        copy.append(heading, message);
        inner.append(mark, copy);
        if (isChristmas) banner.append(createChristmasScene());
        banner.append(inner);

        const birthdayRibbon = document.querySelector('.birthday-ribbon');
        if (birthdayRibbon?.parentNode === document.body) document.body.insertBefore(banner, birthdayRibbon.nextSibling);
        else document.body.prepend(banner);
    }

    async function getEvents() {
        const cached = read();
        if (cached && cached.day === today && Date.now() - Number(cached.at || 0) < CACHE_MS &&
            Array.isArray(cached.events) && cached.events.length > 0) {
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
        if (events.length > 0) {
            write({ day: today, at: Date.now(), events });
        } else {
            try { localStorage.removeItem(KEY); } catch { /* unavailable storage */ }
        }
        return events;
    }

    getEvents().then(showEffects).catch(() => {
        const cached = read();
        if (cached?.day === today && Array.isArray(cached.events) && cached.events.length > 0) showEffects(cached.events);
    });
})();
