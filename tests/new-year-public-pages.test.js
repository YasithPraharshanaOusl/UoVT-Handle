import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withDefaults, renderAboutMain, renderServicesMain, renderContactMain } from '../lib/site-content.js';
import { getSpecialDayTimeline } from '../lib/special-day-effects.js';

const read = path => readFileSync(new URL('../pages/' + path, import.meta.url), 'utf8');
const effects = read('js/special-day-effects.js');
const js = read('js/new-year-experience.js');
const css = read('css/new-year-experience.css');

test('only requested paths can load the enhanced art', () => {
    const pattern = effects.match(/(\/\^.*?\$\/)\.test\(location.pathname\)/)[1];
    const route = new RegExp(pattern.slice(1,-1));
    for (const path of ['/','/about','/contact/','/services','/account','/account/dashboard','/account/login','/account/signup','/account/learn'])
        assert.ok(route.test(path), path);
    for (const path of ['/team','/team/admin','/about-us','/accounts'])
        assert.ok(!route.test(path), path);
});

test('calendar and greeting automatically roll over every year', () => {
    for (const year of [2027, 2028, 2029, 2040]) {
        const now = iso => new Date(iso + '+05:30');
        const event = local => getSpecialDayTimeline({}, now(local)).events.find(e => e.id === 'new-year');
        assert.equal(event((year-1) + '-12-26T23:59:59'), undefined);
        assert.equal(event((year-1) + '-12-27T00:00:00').countdownAt, +now(year + '-01-01T00:00:00'));
        assert.equal(event(year + '-01-01T00:00:00').countdownAt, +now(year + '-01-01T00:00:00'));
        assert.equal(event(year + '-01-02T00:00:00'), undefined);
    }
    assert.doesNotMatch(css + js, /\b202[789]\b/);
    assert.match(effects, /format\(new Date\(target\)\)/);
});

test('the photo and animation are contained in the seasonal greeting', () => {
    assert.match(effects,/banner\.classList\.toggle\('ny-edition--home', newYearEdition/);
    assert.match(effects,/!isChristmas && !isAvurudu && !newYearEdition/);
    assert.match(js,/banner\.isConnected \? banner : null/);
    assert.match(js,/festive-effects-off/);
    assert.match(js,/removeEventListener\('ny-midnight'/);
    assert.doesNotMatch(js,/insertAdjacentElement|createElement\('section'\)/);
    const photo = readFileSync(new URL('../public/images/special-days/new-year/library-reading-room.webp', import.meta.url));
    assert.equal(photo.subarray(8,12).toString(),'WEBP');
    assert.ok(photo.length < 200000);
    assert.match(css,/library-reading-room\.webp/);
    assert.match(css,/data-theme="dark"\]\[data-tone="warm"/);
    for (const [key,render,hero] of [['about',renderAboutMain,'info-hero'],['contact',renderContactMain,'info-hero'],['services',renderServicesMain,'services-hero']]) {
        assert.ok(render(withDefaults(key)).includes('class="' + hero));
    }
    assert.match(read('css/special-day-occasion-premium.css'), /:not\(\[data-ny-edition\]\).*home-landing/);
});
