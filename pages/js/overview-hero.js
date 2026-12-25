// Shared adaptive hero artwork. The existing seasonal runtime owns the selected event.
(() => {
    if (typeof MutationObserver !== 'function') return;
    const publicPage = /^\/(?:about|services|contact)\/?$/.test(location.pathname);
    const findHero = () => document.querySelector(publicPage
        ? 'main:is(.info-page,.services-page) > :is(.info-hero,.services-hero)'
        : '#dashboard > .account-hero, #library > .account-hero, .portal-content:has(.public-filters) > .account-hero, .settings-content .settings-profile-hero');
    if (!publicPage && !findHero()) return;
    const root = document.documentElement;
    const asset = '/images/special-days/christmas/' + (publicPage ? 'christmas-hero.svg' : 'overview-winter.svg');
    const allowed = new Set(['svg', 'defs', 'linearGradient', 'radialGradient', 'stop', 'g', 'path', 'rect', 'circle', 'line', 'polyline', 'polygon', 'use']);
    let template = null, pending = null, mounted = null;
    const christmas = () => root.dataset.studentHeroEvent === 'christmas-day';

    function readArtwork(text) {
        const svg = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
        if (svg.localName !== 'svg' || svg.namespaceURI !== 'http://www.w3.org/2000/svg') throw new Error('Invalid seasonal artwork');
        // Only the known local vector illustration, never scripts or remote references.
        for (const node of [svg, ...svg.querySelectorAll('*')]) {
            if (!allowed.has(node.localName)) throw new Error('Unsupported artwork element');
            for (const attr of node.attributes) {
                if (/^on/i.test(attr.name) || attr.localName === 'style' ||
                    (attr.localName === 'href' && !attr.value.startsWith('#')) ||
                    /url\(\s*[^#\s]/i.test(attr.value)) throw new Error('Unsafe artwork attribute');
            }
        }
        svg.setAttribute('class', 'overview-winter-art');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        return svg;
    }

    function sync() {
        if (!christmas()) {
            if (mounted) { mounted.remove(); mounted = null; }
            return;
        }
        const hero = findHero();
        if (!hero) return;
        if (mounted?.isConnected && mounted.parentNode === hero) return;
        if (mounted) { mounted.remove(); mounted = null; }
        if (template) {
            mounted = document.importNode(template, true);
            hero.prepend(mounted);
            return;
        }
        if (pending) return;
        pending = fetch(asset + '?v=' + encodeURIComponent(root.dataset.appVersion || 'dev'), { credentials: 'same-origin' })
            .then(response => {
                if (!response.ok) throw new Error('Artwork unavailable');
                return response.text();
            })
            .then(text => {
                template = readArtwork(text);
                sync(); // A date/preview change during the fetch must not mount stale artwork.
            })
            .catch(() => { /* The neutral theme-aware hero remains readable on failure. */ })
            .finally(() => { pending = null; });
    }

    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-student-hero-event'] });
    // The secondary pages replace their loading shell after the API response.
    if (publicPage) document.addEventListener('site-main-ready', sync);
    sync();
})();
