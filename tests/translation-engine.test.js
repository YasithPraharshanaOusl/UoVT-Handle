import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { validateTranslationDraft } from '../lib/translator-validators.js';
import { extract } from '../scripts/scan-phrases.js';

test('a saved {count} template translates any single number, and English is restored', async () => {
    const node = value => ({ nodeType: 3, nodeValue: value, parentElement: null });
    const nodes = ['{n} files shared', 'Room 4', '2 of 5 done'].map(v => node(v.replace('{n}', '39')));
    const body = { nodeType: 1, closest: () => null, hasAttribute: () => false, matches: () => false, childNodes: nodes };
    const translations = { '{count} files shared': 'ගොනු {count}ක්' };
    const window = {};
    vm.runInNewContext(readFileSync(new URL('../pages/js/site-translator.js', import.meta.url), 'utf8'), {
        window, console, Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 }, document: { body, documentElement: {} },
        MutationObserver: class { observe() {} disconnect() {} },
        fetch: async url => ({ ok: true, json: async () => url.includes('languages')
            ? { languages: [{ code: 'en' }, { code: 'si' }] }
            : { translations: url.endsWith('si') ? translations : {} } })
    });
    await window.ullmsTranslator.setLocale('si', {});
    assert.deepEqual(nodes.map(n => n.nodeValue), ['ගොනු 39ක්', 'Room 4', '2 of 5 done']);
    await window.ullmsTranslator.setLocale('en', {});
    assert.equal(nodes[0].nodeValue, '39 files shared');
});

test('brand changes are blocked and suspicious Sinhala is warned about', () => {
    assert.ok(validateTranslationDraft({ sourceText: 'Welcome to ULLMS', translation: 'සාදරයෙන් පිළිගනිමු' }).error);
    assert.equal(validateTranslationDraft({ sourceText: '3 links', translation: 'සබැඳි 4' }).warnings.length, 1);
});

test('the scanner reads visible text and attributes but not scripts', () => {
    const found = extract('<script>"<p>no</p>"</script>\n<button title="Close panel">Save now</button>');
    assert.deepEqual(found.map(item => item.text).sort(), ['Close panel', 'Save now']);
});
