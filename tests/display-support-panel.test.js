// Focused tests for the shared display and support panel changes. No browser or database required.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const preferences = fs.readFileSync(new URL('../pages/js/site-preferences.js', import.meta.url), 'utf8');
const widget = fs.readFileSync(new URL('../pages/js/support-widget.js', import.meta.url), 'utf8');
const between = (source, start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));

test('appearance reset applies and persists only theme, style and size defaults', () => {
    const code = between(preferences, "reset.addEventListener('click',", "        panel.querySelector('.site-pref-close')");
    const storage = { theme: 'theme', style: 'style', size: 'size' };
    const saved = {}, applied = {};
    let click;
    vm.runInNewContext(code, {
        reset: { addEventListener(name, fn) { assert.equal(name, 'click'); click = fn; } },
        storage, setPreference: (key, value) => { saved[key] = value; },
        renderTheme: value => { applied.theme = value; },
        renderStyle: value => { applied.style = value; },
        renderSize: value => { applied.size = value; }
    });
    click();
    assert.deepEqual(saved, { theme: 'auto', style: 'standard', size: 'normal' });
    assert.deepEqual(applied, saved);
});

test('preferences use the real viewport room and switch to side layout when short', () => {
    const code = between(preferences, '    function fitPreferences() {', '    function fitPreferencesSoon() {');
    const props = {}, state = {};
    const panel = { hidden: false, style: { setProperty(k,v) { props[k] = v; } }, classList: { toggle(k,v) { state[k] = v; } } };
    const window = { innerHeight: 800, visualViewport: { height: 260, offsetTop: 20 } };
    const controls = { getBoundingClientRect: () => ({ top: 600 }) };
    vm.runInNewContext(code + '\nfitPreferences();', { window, panel, controls });
    assert.equal(props['--pref-room'], '236px');
    assert.equal(props['--pref-top'], '28px');
    assert.equal(props['--pref-bottom'], '528px');
    assert.equal(state['site-pref-short'], true);
});

test('quick-question send preserves a different draft and prevents duplicate submissions', async () => {
    const code = between(widget, '    async function sendText(raw) {', "    supportForm.addEventListener('submit'");
    let resolveFetch;
    const support = { mode: 'ready', signedIn: true, active: false, sending: false };
    const supportInput = { value: 'Keep my draft', focus() {} };
    const sent = [];
    const supportEmail = { value: '', matches: () => false };
    const pending = { querySelector: () => ({ textContent: '' }), remove() {} };
    const context = {
        support, supportInput, supportEmail, supportCategory: { value: 'other' },
        supportPanel: { hidden: false }, sessionStorage: { setItem() {} },
        addPending: () => pending, autosize() {}, render() {}, setSupportMessage() {},
        pollSupport: async () => {},
        fetch: (_url, init) => { sent.push(JSON.parse(init.body).text); return new Promise(resolve => { resolveFetch = resolve; }); }
    };
    const sendText = vm.runInNewContext(code + '\nsendText;', context);
    const first = sendText('Forgot password');
    assert.equal(supportInput.value, 'Keep my draft');
    assert.equal(await sendText('Duplicate'), false);
    resolveFetch({ ok: true, json: async () => ({}) });
    assert.equal(await first, true);
    assert.deepEqual(sent, ['Forgot password']);
    assert.equal(supportInput.value, 'Keep my draft');
    assert.equal(support.sending, false);
});

test('seasonal occasion list splits whitespace correctly', () => {
    const expression = preferences.match(/const activeOccasions = (.*?);/)[1];
    const result = vm.runInNewContext(expression, { document: { documentElement: { dataset: { specialDay: 'new-year christmas-day' } } } });
    assert.deepEqual(Array.from(result), ['new-year', 'christmas-day']);
});
