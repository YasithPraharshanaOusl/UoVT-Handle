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

test('visual theme and text-size choices track the existing selects', () => {
    const code = between(preferences, '    function syncChoiceControls() {', '    function setThemeMenu(open)');
    const swatch = { dataset: {} }, label = { textContent: '' };
    const themeButton = { querySelector: selector => selector === '.site-pref-swatch' ? swatch : label };
    const button = (key, value) => ({ dataset: { [key]: value }, attrs: {}, setAttribute(k,v) { this.attrs[k]=v; } });
    const themes = ['light','night'].map(v => button('prefTheme',v));
    const sizes = ['normal','large'].map(v => button('prefSize',v));
    const themeSelect = { value:'night', selectedOptions:[{ value:'night', textContent:'Night (dark + warm)' }] };
    const sizeSelect = { value:'large' };
    const panel = { querySelector: () => themeButton, querySelectorAll: selector => selector === '[data-pref-theme]' ? themes : sizes };
    vm.runInNewContext(code + '\nsyncChoiceControls();', { panel, themeSelect, sizeSelect });
    assert.equal(swatch.dataset.swatch,'night');
    assert.equal(label.textContent,'Night');
    assert.deepEqual(themes.map(b=>b.attrs['aria-pressed']),['false','true']);
    assert.deepEqual(sizes.map(b=>b.attrs['aria-pressed']),['false','true']);
});
test('music switch reflects the player state, including failure and loading', () => {
    const code = between(preferences, '    function syncMusicControls(', "    window.addEventListener('ullms:special-theme-music-state'");
    const input={}, volume={ setAttribute() {} }, output={}, status={}, row={ querySelector:()=>output };
    const nodes={'[data-pref-music]':input,'[data-pref-volume]':volume,'.site-pref-volume':row,'[data-pref-music-status]':status};
    const panel={querySelector:s=>nodes[s]};
    const window = { ullmsNewYearExperience: { getMusicState() { return { playing: true, pending: false, volume: .42 }; } } };
    const sync=vm.runInNewContext(code+'\nsyncMusicControls;', {panel, window});
    sync();
    assert.equal(input.checked,true); assert.equal(volume.value,'42');
    sync({playing:true,pending:false,volume:.42});
    assert.equal(input.checked,true); assert.equal(row.hidden,false); assert.equal(volume.value,'42'); assert.equal(output.textContent,'42%');
    sync({enabled:true,playing:false,pending:true,volume:.42});
    assert.equal(input.disabled,false); assert.equal(input.checked,true); assert.equal(row.hidden,false);
    sync({enabled:true,playing:false,waitingForGesture:true,volume:.42});
    assert.equal(input.checked,true); assert.match(status.textContent,/interact/);
    sync({enabled:true,playing:false,pending:false,volume:.42,error:true});
    assert.equal(input.disabled,false); assert.equal(input.checked,true); assert.match(status.textContent,/try again/);
    sync({enabled:false,playing:false,pending:false,volume:.42});
    assert.equal(input.checked,false); assert.equal(row.hidden,true);
    sync(null); assert.equal(input.disabled,true);
    delete window.ullmsNewYearExperience;
    sync(); assert.equal(input.disabled,true); assert.match(status.textContent,/not available/);
});
test('player volume persists, clamps bounds, and does not change playback state', () => {
    const source = fs.readFileSync(new URL('../pages/js/new-year-experience.js', import.meta.url), 'utf8');
    const code = between(source, '    function setMusicVolume(value) {', '    function fadeOutMusic(');
    const music={volume:.42}; const saved={}; let events=0;
    const state=vm.createContext({music,musicBaseVolume:.42,musicFadeTimer:0,localStorage:{setItem(k,v){saved[k]=v;}},publishMusicState(){events++;}});
    vm.runInContext(code+'\nsetMusicVolume(.67);setMusicVolume(2);setMusicVolume(NaN);',state);
    assert.equal(music.volume,1);
    assert.equal(saved['ullms-festive-volume'],'1');
    assert.equal(events,2);
    assert.ok(!code.includes('music.play('));
});
