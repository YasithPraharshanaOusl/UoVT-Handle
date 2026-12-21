import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = readFileSync(new URL('../pages/js/special-day-effects.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../pages/css/avurudu-special-effects.css', import.meta.url), 'utf8');
const lamp = readFileSync(new URL('../public/images/special-days/avurudu-2027/pahana-oil-lamp.svg', import.meta.url), 'utf8');

test('Avurudu pahana uses a separately animated flame over the local lamp body', () => {
    assert.ok(js.includes('function avuruduPahana(className)'));
    assert.ok(js.includes("avuruduPahana('avurudu-hero-art__pahana')"));
    assert.ok(js.includes("avuruduPahana('avurudu-mark-icon')"));
    assert.ok(css.includes('.public-home-page .avurudu-pahana-flame'));
    assert.ok(css.includes('.special-day-banner.is-avurudu .avurudu-pahana-flame'));
    assert.ok(css.includes('@keyframes avurudu-pahana-flame'));
    assert.ok(css.includes('@keyframes avurudu-pahana-glow'));
    assert.doesNotMatch(lamp, /<path[^>]+d="M60 15C56 26/);
    assert.match(lamp, /lampBrass/);
});

test('Avurudu sunrise reveal and koha glide are deliberately slow and transform-only', () => {
    assert.ok(css.includes('@keyframes avurudu-sunrise-emerge'));
    assert.ok(css.includes('@keyframes avurudu-sunrise-glow'));
    assert.ok(css.includes('@keyframes avurudu-koha-glide'));
    assert.match(css, /avurudu-sunrise-emerge 7s/);
    assert.match(css, /avurudu-hero-art__sunrise\{[^}]*opacity:\.68/);
    assert.match(css, /mix-blend-mode:screen/);
    assert.match(css, /avurudu-koha-glide 34s/);
    assert.match(css, /cubic-bezier\(\.42,0,\.28,1\)/);
    assert.match(css, /translate3d\(27vw,-2px,0\)/);
    assert.ok(js.includes("kit-avurudu-sunrise.svg"));
    assert.ok(js.includes("kit-koha-bird.svg"));
});

test('all new Avurudu animations respect pause, hidden-tab, and reduced-motion states', () => {
    assert.ok(css.includes('html.festive-effects-off .avurudu-pahana-flame'));
    assert.ok(css.includes('html.avurudu-document-hidden .avurudu-pahana-flame'));
    assert.ok(css.includes('@media(prefers-reduced-motion:reduce)'));
    assert.ok(css.includes('html.festive-effects-off .avurudu-pahana-wrap::before{animation:none!important'));
    assert.ok(css.includes('.avurudu-hero-art__asset'));
});

test('animation layers remain non-interactive and do not replace Standard Theme geometry', () => {
    assert.ok(css.includes('pointer-events:none'));
    assert.ok(css.includes('.avurudu-hero-art{position:absolute'));
    const protectedRoots = ['.home-shell', '.home-landing', '.home-hero-grid', '.home-hero-copy', '.home-button', '.home-preview-card', '.home-feature-card'];
    const forbidden = /(?:^|;)\\s*(?:font-size|font-family|width|min-width|max-width|height|min-height|max-height|padding(?:-[a-z-]+)?|margin(?:-[a-z-]+)?|gap|grid-template(?:-[a-z-]+)?)\\s*:/i;
    for (const [selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (protectedRoots.some(root => selector.trim().endsWith(root))) assert.equal(forbidden.test(body), false, selector);
    }
});
