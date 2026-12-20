// Public/student special-day banner and theme selector. Effects are CSS-only and respect reduced-motion preferences.
(() => {
    const KEY = 'ullms-special-days-v4';
    const CACHE_MS = 15 * 60 * 1000;
    const root = document.documentElement;
    const todayParts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date());
    const todayValues = Object.fromEntries(todayParts.map(part => [part.type, part.value]));
    const today = todayValues.year + '-' + todayValues.month + '-' + todayValues.day;
    const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
    const write = value => { try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* visual effects still work without storage */ } };

    function loadStyles() {
        if (document.querySelector('link[data-special-day-styles]')) return;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = '/css/special-day-effects.css?v=' + encodeURIComponent(root.dataset.appVersion || 'dev') + '&r=3';
        link.dataset.specialDayStyles = '1';
        document.head.append(link);
    }

    function removeEffects() {
        delete root.dataset.specialDay;
        document.querySelector('.special-day-banner')?.remove();
        document.querySelector('.special-day-atmosphere')?.remove();
    }

    // Keep the gentle snowfall that accompanies Christmas; it is separate from the banner design.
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

    function showEffects(events) {
        if (!Array.isArray(events) || !events.length) { removeEffects(); return; }
        const safe = events.filter(event =>
            event && /^[a-z0-9-]{2,50}$/.test(event.id) &&
            typeof event.label === 'string' && typeof event.icon === 'string' &&
            typeof event.message === 'string'
        );
        if (!safe.length) { removeEffects(); return; }

        root.dataset.specialDay = safe.map(event => event.id).join(' ');
        showChristmasSnowfall(safe);
        loadStyles();
        document.querySelector('.special-day-banner')?.remove();

        const banner = document.createElement('aside');
        banner.className = 'special-day-banner';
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

        const heading = document.createElement('strong');
        heading.className = 'special-day-title';
        heading.textContent = safe.map(event => event.label).join(' · ');

        const message = document.createElement('span');
        message.className = 'special-day-message';
        message.textContent = safe.map(event => event.message).join(' ');

        copy.append(heading, message);
        inner.append(mark, copy);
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
            try { localStorage.removeItem(KEY); } catch { /* ignore unavailable storage */ }
        }
        return events;
    }

    getEvents().then(showEffects).catch(() => {
        const cached = read();
        if (cached?.day === today && Array.isArray(cached.events) && cached.events.length > 0) showEffects(cached.events);
    });
})();
