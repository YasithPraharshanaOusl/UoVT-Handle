import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { phraseQueue, phrasePagination } from '../lib/phrase-library.js';

const library = {
    state: { language: 'si', page: 1, status: 'all', pageSize: 25 },
    result: { items: [{ id: 1, source_text: 'A <tag> & "quote"', translations: { si: 'සිංහල " & <script>' } },
        { id: 2, source_text: '.env.local', translations: {} }] },
    pageCount: 2
};
library.selected = library.result.items[0];

test('inline admin selection gets escaped, bounded current-page translations only', () => {
    const html = phraseQueue('/team/admin/translations', library, false, { editorAnchor: true, inlineSelection: true });
    assert.match(html, /aria-current="true" data-inline-phrase data-translation="සිංහල &quot; &amp; &lt;script&gt;" data-technical="false"/);
    assert.match(html, /A &lt;tag&gt; &amp; &quot;quote&quot;/);
    assert.match(html, /data-translation="" data-technical="true"/);
    assert.equal((html.match(/data-inline-phrase/g) || []).length, 2);
    assert.doesNotMatch(phraseQueue('/team/translator/phrases', library, true), /data-inline-phrase|data-translation=/);
    assert.match(phrasePagination('/team/admin/translations', library), /data-phrase-next-page/);
});

test('admin page retains the real authenticated form and no-JS links', () => {
    const source = readFileSync(new URL('../pages/team/admin/translations.jsx', import.meta.url), 'utf8');
    assert.match(source, /adminMay\(req, store, 'admin.translator.manage'\)/);
    assert.match(source, /verifyCsrfToken/);
    assert.match(source, /method="POST" data-phrase-edit/);
    assert.match(source, /editorAnchor: true, inlineSelection: true/);
    assert.match(source, /data-admin-phrase-region/);
    assert.match(source, /data-phrase-skip/);
    assert.match(source, /\/js\/admin-phrase-library.js/);
});

test('client changes phrases and Skip locally without fetch, and never discards a draft silently', async () => {
    const { runInNewContext } = await import('node:vm');
    const listeners = {};
    const windowListeners = new Set();
    const status = { hidden: true, textContent: '' };
    const base = 'https://example.test/team/admin/translations';
    const target = { value: 'first' };
    const source = { value: 'First' };
    const skip = { href: base + '?phrase=2#phrase-edit', hidden: false, removeAttribute() { delete this.href; } };
    const form = {
        dataset: { original: 'first' },
        querySelector(selector) { return ({ '[data-toolkit-target]': target, '[data-toolkit-source]': source, '[data-phrase-skip]': skip })[selector]; }
    };
    const row = (id, text, translation, technical = false) => ({
        href: base + '?phrase=' + id + '#phrase-edit',
        dataset: { translation, technical: String(technical) },
        current: id === 1,
        querySelector: () => ({ textContent: text }),
        getAttribute(name) { return name === 'aria-current' && this.current ? 'true' : null; },
        setAttribute() { this.current = true; },
        removeAttribute() { this.current = false; },
        hasAttribute: () => true,
        closest() { return this; }
    });
    const rows = [row(1, 'First', 'first'), row(2, 'Second', 'second'), row(3, '.env.local', '', true), row(4, 'Fourth', 'fourth')];
    const region = {
        querySelector(selector) { return ({ '[data-phrase-edit]': form, '[data-phrase-feedback]': status, '[data-phrase-editor-feedback]': { hidden: true, textContent: '' } })[selector] || null; },
        querySelectorAll: () => rows,
        contains: () => true
    };
    const main = { querySelector: () => region, addEventListener: (type, fn) => { listeners[type] = fn; } };
    let replacements = 0;
    let requests = 0;
    let discard = false;
    const window = {
        location: new URL(base), DOMParser: class {},
        fetch() { requests++; throw new Error('Unexpected network request'); },
        history: { replaceState(_state, _title, value) { replacements++; window.location = new URL(value); } },
        matchMedia: () => ({ matches: false }),
        confirm: () => discard,
        addEventListener: type => windowListeners.add(type),
        removeEventListener: type => windowListeners.delete(type)
    };
    runInNewContext(readFileSync(new URL('../pages/js/admin-phrase-library.js', import.meta.url), 'utf8'), {
        window, URL, document: { querySelector: () => main }
    });
    function click(link) {
        const event = { target: link, button: 0, preventDefault() { this.defaultPrevented = true; } };
        listeners.click(event);
        assert.equal(event.defaultPrevented, true);
    }
    click(rows[1]);
    assert.equal(target.value, 'second');
    assert.equal(source.value, 'Second');
    assert.equal(form.dataset.original, 'second');
    assert.equal(new URL(form.action).searchParams.get('phrase'), '2');
    assert.equal(rows[1].current, true);
    assert.equal(rows[0].current, false);
    assert.equal(skip.href, rows[3].href);
    assert.equal(requests, 0);
    target.value = 'unsaved';
    listeners.input({ target });
    assert.ok(windowListeners.has('beforeunload'));
    click(rows[0]);
    assert.equal(target.value, 'unsaved');
    assert.equal(replacements, 1);
    discard = true;
    click(rows[0]);
    assert.equal(target.value, 'first');
    assert.equal(windowListeners.has('beforeunload'), false);
    skip.closest = () => skip;
    skip.hasAttribute = () => true;
    click(skip);
    assert.equal(target.value, 'second');
    assert.equal(requests, 0);
});
