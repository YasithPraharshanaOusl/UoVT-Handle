import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('public homepage keeps the shared navigation, announcement region and footer', () => {
    const page = read('pages/index.jsx');
    assert.match(page, /<nav\.comp><\/nav\.comp>/);
    assert.match(page, /id="publicAnnouncements"/);
    assert.match(page, /<footer\.comp><\/footer\.comp>/);
    assert.match(page, /home-premium\.css/);
    assert.match(page, /home-hero\.comp/);
    assert.match(page, /home-features\.comp/);
    assert.match(page, /applyPublicCache\(req, res\)/);
});

test('homepage calls to action use the established account and public-resource routes', () => {
    const hero = read('component/home-hero.comp.jsx');
    const features = read('component/home-features.comp.jsx');
    assert.match(hero, /href="\/account"/);
    assert.match(hero, /href="\/account\/signup"/);
    assert.match(hero, /href="\/account\/login"/);
    assert.match(features, /href="\/account\/public"/);
    assert.match(features, /href="\/contact"/);
    assert.match(hero, /aria-labelledby="homeTitle"/);
});

test('homepage content uses semantic sections and does not fabricate platform statistics', () => {
    const hero = read('component/home-hero.comp.jsx');
    const features = read('component/home-features.comp.jsx');
    assert.match(hero, /<h1 id="homeTitle">/);
    assert.match(features, /aria-labelledby="homeIntroTitle"/);
    assert.match(features, /aria-labelledby="homeFeaturesTitle"/);
    assert.match(features, /aria-labelledby="homeStartTitle"/);
    assert.doesNotMatch(hero + features, /\b(?:\d{2,3}%|\d{3,} students|\d{2,} resources)\b/i);
});

test('homepage styling follows ULLMS semantic theme tokens and adapts to smaller screens', () => {
    const css = [
        'home-premium.css',
        'home-premium-sections.css',
        'home-premium-responsive.css'
    ].map(name => read('pages/css/' + name)).join(' ');
    for (const token of ['--t-bg', '--t-surface', '--t-text', '--t-muted', '--t-border', '--t-accent', '--t-accent-dark', '--t-grad']) {
        assert.ok(css.includes(token), token + ' is missing');
    }
    for (const breakpoint of [1000, 760, 420]) {
        assert.ok(css.includes('@media (max-width: ' + breakpoint + 'px)'), breakpoint + 'px breakpoint is missing');
    }
    assert.ok(css.includes('prefers-reduced-motion: reduce'));
});
test('the site-wide special-day banner and snowfall remain the single seasonal effects system', () => {
    const server = read('server.js');
    const effects = read('pages/js/special-day-effects.js');
    assert.match(server, /<script src="\/js\/special-day-effects\.js" defer><\/script>/);
    assert.match(effects, /showChristmasSnowfall\(safe\)/);
    assert.match(effects, /special-day-atmosphere/);
    assert.match(effects, /christmas-sleigh-flight/);
    assert.match(effects, /prefers-reduced-motion/);
    assert.doesNotMatch(read('pages/index.jsx'), /snowCanvas|seasonal\.js/);
});

test('homepage stylesheets stay within the file-size limit and CSS colour ratchet baseline', () => {
    const baseline = JSON.parse(read('tests/css-colour-baseline.json'));
    for (const name of ['home-premium.css', 'home-premium-sections.css', 'home-premium-responsive.css']) {
        const css = read('pages/css/' + name);
        assert.ok(css.split('\n').length <= 800, name + ' must stay below 800 lines');
        assert.equal(baseline[name], 0, name + ' must be included in the CSS colour baseline');
    }
});
