import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const ownerKey = 'ullms-translator-settings:reviewer:test';
const themeKey = 'ullms-theme';

function page(saved = {}) {
    const values = new Map(Object.entries(saved));
    const callbacks = {};
    const control = (name = '') => ({
        name, value: '', hidden: true, checked: false, options: [],
        setAttribute() {}, replaceChildren(...options) { this.options = options; },
        addEventListener(type, fn) { this[type] = fn; }
    });
    const theme = control(), field = control('theme'), density = control('density');
    const highContrast = { ...control('highContrast'), type: 'checkbox' };
    const status = {}, form = { ...control(), elements: [field, density, highContrast], querySelector: () => status };
    const focus = control(), densityButton = control(), connection = control();
    const selectors = {
        '[data-focus-toggle]': focus, '[data-density-toggle]': densityButton, '[data-theme-toggle]': theme,
        '[data-translator-settings] [name=theme]': field, '[data-translator-settings] [name=density]': density,
        '[data-translator-settings]': form, '[data-translator-offline]': connection
    };
    const shell = { dataset: { translatorOwner: 'reviewer:test', translatorPage: 'settings' }, querySelector: selector => selectors[selector] || null };
    const html = { dataset: {}, style: {} };
    const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
    const window = { matchMedia: () => ({ matches: true }), addEventListener: (type, fn) => callbacks[type] = fn };
    const ctx = vm.createContext({
        window, localStorage: storage, navigator: { onLine: true }, location: { pathname: '/team/translator/settings' },
        document: { documentElement: html, querySelector: () => shell }, Option: function(label, value) { this.label = label; this.value = value; },
        Date: class extends Date { getHours() { return 12; } }
    });
    vm.runInContext(read('pages/js/theme-boot.js'), ctx);
    vm.runInContext(read('pages/js/translator-settings.js'), ctx);
    return { values, theme, field, density, highContrast, status, form, shell, html, callbacks, api: window.ullmsTheme };
}

test('translator uses the main theme on entry, even if a legacy workspace theme was saved', () => {
    const p = page({ [themeKey]: 'eyecare', [ownerKey]: JSON.stringify({ theme: 'dark', density: 'comfortable' }) });
    assert.equal(p.theme.value, 'eyecare');
    assert.equal(p.field.value, 'eyecare');
    assert.equal(p.html.dataset.tone, 'eyecare');
    assert.equal(p.shell.dataset.density, 'comfortable');
    assert.equal(p.values.get(themeKey), 'eyecare');
    assert.deepEqual(p.theme.options.map(option => option.value), Array.from(p.api.THEMES));
});

test('every toolbar choice saves the shared raw key and synchronizes the settings control', () => {
    const p = page();
    for (const choice of p.api.THEMES) {
        p.theme.value = choice;
        p.theme.change();
        assert.equal(p.values.get(themeKey), choice);
        assert.equal(p.field.value, choice);
        const publicPage = page({ [themeKey]: choice });
        assert.equal(p.html.dataset.tone, publicPage.html.dataset.tone);
        assert.equal(p.html.dataset.theme, publicPage.html.dataset.theme);
    }
    assert.equal(p.values.has(ownerKey), false, 'toolbar does not save a separate workspace theme');
});

test('storage events pick up website changes; settings save keeps accessibility and density separate', () => {
    const p = page({ [themeKey]: 'light', [ownerKey]: JSON.stringify({ theme: 'contrast' }) });
    assert.equal(p.highContrast.checked, true);
    p.values.set(themeKey, 'ocean');
    p.callbacks.storage({ key: themeKey });
    assert.equal(p.theme.value, 'ocean');
    assert.equal(p.field.value, 'ocean');
    assert.equal(p.html.dataset.tone, 'ocean');
    p.field.value = 'night';
    p.density.value = 'comfortable';
    p.highContrast.checked = false;
    p.form.submit({ preventDefault() {} });
    assert.equal(p.values.get(themeKey), 'night');
    assert.equal(p.theme.value, 'night');
    assert.equal(p.html.dataset.theme, 'dark');
    assert.equal(p.shell.dataset.highContrast, false);
    const saved = JSON.parse(p.values.get(ownerKey));
    assert.equal(saved.highContrast, false);
    assert.equal(saved.density, 'comfortable');
    assert.equal('theme' in saved, false);
    assert.match(p.status.textContent, /Settings saved/);
    const reopened = page(Object.fromEntries(p.values));
    assert.equal(reopened.theme.value, 'night');
    assert.equal(reopened.shell.dataset.density, 'comfortable');
    assert.match(read('pages/js/site-preferences.js'), /addEventListener\('storage', event => \{\s*if \(event\.key === storage\.theme \|\| event\.key === null\) renderTheme\(getPreference\(storage\.theme, 'auto'\)\)/);
});

test('settings form uses a full-row action footer and fixed-size inline checkboxes', () => {
    const css = read('pages/css/translator-workspace-v2.css');
    const markup = read('pages/team/translator/settings.jsx');
    assert.match(markup, /<div class="trn-settings-actions"><button[^>]*>Save settings/);
    assert.match(css, /\.trn-settings\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\);align-items:start/);
    assert.match(css, /\.trn-settings-actions\{grid-column:1\/-1;display:flex/);
    assert.match(css, /label\.trn-check-label input\[type=checkbox\]\{[^}]*inline-size:18px;block-size:18px/);
});

test('legacy portal palette does not override translator asides or text in shared themes', () => {
    const theme = read('pages/css/theme.css');
    const css = read('pages/css/translator-workspace-v2.css');
    for (const selector of ['html[data-theme="dark"]', 'html[data-tone="rose"]', 'html[data-tone="lavender"]']) {
        assert.ok(theme.includes(selector + ' :where(body:not(.trn-body)) aside:not(.site-preference-controls)'));
        assert.ok(!theme.includes(selector + ' aside:not(.site-preference-controls)'));
    }
    assert.ok(theme.includes('html[data-theme="dark"] body:where(:not(.trn-body))'));
    assert.ok(theme.includes('html[data-tone="sepia"] :where(body:not(.trn-body)) li'));
    assert.match(css, /\.trn-v2 \.trn-sidebar\{[^}]*background:var\(--t-surface\)/);
    assert.match(css, /\.trn-v2 aside\.trn-workbench-helper\{border:0;background:transparent/);
    assert.match(css, /body\.trn-body:has\(\.trn-v2\)\{background:var\(--t-bg\)/);
});

test('phrase workspace keeps navigation and actions compact with responsive filters', () => {
    const markup = read('pages/team/translator/phrases.jsx');
    const css = read('pages/css/translator-workspace-v2.css');
    const js = read('pages/js/translator-toolkit.js');
    assert.match(markup, /trn-editor-actions[\s\S]*?trn-editor-nav[\s\S]*?data-bookmark-phrase[\s\S]*?pl-save/);
    assert.match(markup, /class="pl-list">\$\{phraseQueue\([^\n]*\$\{phrasePagination\(path, library\)\}<\/div>/);
    assert.match(markup, /data-technical="\$\{isNonTranslatableSource\(selected.source_text\)\}"/);
    assert.match(css, /@media\(max-width:650px\)\{\.trn-v2 \.trn-filterbar\.phrase-filters\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
    assert.match(js, /Technical phrase — no translation required/);
    assert.match(js, /Source is too short for similarity matching/);
    assert.match(js, /Intl\.Segmenter/);
});
