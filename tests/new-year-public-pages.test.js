import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withDefaults, renderAboutMain, renderServicesMain, renderContactMain } from '../lib/site-content.js';

const read = path => readFileSync(new URL('../pages/' + path, import.meta.url), 'utf8');
const effects = read('js/special-day-effects.js');
const js = read('js/new-year-experience.js');
const css = read('css/new-year-experience.css');

test('only requested paths can load the enhanced art', () => {
    const pattern = effects.match(/(\/\^.*?\$\/)\.test\(location.pathname\)/)[1];
    const route = new RegExp(pattern.slice(1,-1));
    for (const path of ['/','/about','/contact/','/services','/account','/account/dashboard','/account/login'])
        assert.ok(route.test(path), path);
    for (const path of ['/team','/team/admin','/account/learn','/about-us','/account/signup'])
        assert.ok(!route.test(path), path);
});

test('decorations attach to rendered content without replacing the auth layout or clock', () => {
    for (const [key,render,hero] of [['about',renderAboutMain,'info-hero'],['contact',renderContactMain,'info-hero'],['services',renderServicesMain,'services-hero']]) {
        assert.ok(render(withDefaults(key)).includes('class="' + hero));
        assert.ok(js.includes('.' + hero));
    }
    for (const name of ['account-hero','student-auth-story']) {
        assert.ok(read('account.jsx').includes('class="' + name + '"'));
        assert.ok(js.includes('.' + name));
    }
    assert.match(js,/site-main-ready/);
    assert.doesNotMatch(css,/student-auth-story\s*\{[^}]*position/);
    assert.doesNotMatch(js,/insertAdjacentElement|createElement\('section'\)/);
    assert.match(js,/festive-effects-off/);
    assert.match(js,/removeEventListener\('ny-midnight'/);
});
