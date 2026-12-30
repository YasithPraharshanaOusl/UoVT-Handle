import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { phraseQueue, phraseFilters, phraseStatusPills } from '../lib/phrase-library.js';
import { toolkitLookup, toolkitSuggestions } from '../lib/translator-toolkit-view.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const library = {
    targets: [{code:'si', name:'Sinhala', enabled:true}],
    state: {language:'si', page:1, q:'', status:'all', sort:'alphabetical', pageSize:25},
    stats: {total:2, translated:1, pending:1, percentage:50},
    result: {items:[{id:1, source_text:'A <tag>', translations:{si:'පරිවර්තනය'}},{id:2,source_text:'Another phrase', translations:{}}]}
};
test('compact bulk tools are opt-in; translator view exposes no delete control', () => {
    const compact = phraseQueue('/team/translator/phrases', library, true, {compact:true});
    assert.match(compact, /<details class="trn-queue-bulk"><summary>Select to delete<\/summary>/);
    assert.match(compact, /form="phrase-delete"/);
    assert.match(compact, /data-state="translated">Translated/);
    assert.match(compact, /A &lt;tag&gt;/);
    assert.doesNotMatch(phraseQueue('/team/translator/phrases', library, false, {compact:true}), /bulk-delete|data-select-phrase/);
    assert.doesNotMatch(phraseQueue('/team/admin/translations', library, true), /trn-queue-bulk/);
});
test('filter labels, progress and independently accessible helpers are retained', () => {
    const html = phraseFilters('/team/translator/phrases', library, true);
    for (const label of ['Language','Search','Status','Sort','Per page']) assert.match(html, new RegExp('<label>' + label));
    assert.match(html,/50%/);
    assert.match(toolkitLookup(),/data-toolkit-lookup/);
    assert.match(toolkitSuggestions(),/data-suggestions/);
});
test('new page styling uses scoped theme tokens and scalable readable font sizes', () => {
    const css = read('pages/css/translator-phrases.css');
    assert.doesNotMatch(css, /#[\da-f]{3,8}\b|rgb\(|font-size:\s*(?:0\b|\d+px)/i);
    assert.doesNotMatch(css, /\.trn-v2(?!\[data-translator-page="phrases"\])/);
    assert.match(css, /var\(--t-focus\)/);
    assert.match(css, /data-editor-size="large"[^{}]+\{font-size:1\.2rem!important\}/);
    assert.match(css, /data-editor-size="xlarge"[^{}]+\{font-size:1\.4rem!important\}/);
    assert.match(css, /data-focus="true"[^{}]+\{grid-template-columns:minmax\(0,1fr\)/);
    assert.match(css, /@container \(max-width:45rem\)/);
    assert.equal(JSON.parse(read('tests/css-colour-baseline.json'))['translator-phrases.css'],0);
});
test('helpers show without tabs, and closed bulk selection clears', () => {
    const js = read('pages/js/translator-phrases.js');
    assert.doesNotMatch(js,/data-helper-tab|ullms-phrase-helper/);
    assert.match(js,/if \(event\.currentTarget\.open\) return;\s*for \(const input of rows\) input\.checked = false/);
    assert.match(js,/saveHint\.hidden = window\.ullmsTranslatorSettings\?\.shortcuts === false/);
    assert.doesNotMatch(read('pages/team/translator/phrases.jsx'),/data-helper-tab|data-helper-pane/);
});
test('status pills filter the list and the filter form keeps the chosen status', () => {
    const state = {...library.state, status:'missing'};
    const pills = phraseStatusPills('/team/translator/phrases', {...library, state});
    assert.match(pills, /status=missing[^"]*" title="Phrases that still need a translation" aria-current="true">Pending <b>1<\/b>/);
    assert.match(pills, /title="Translated phrases \(50% complete\)">Done <b>1<\/b>/);
    const form = phraseFilters('/team/translator/phrases', {...library, state}, true, {pills:true});
    assert.match(form, /<input type="hidden" name="status" value="missing">/);
    assert.doesNotMatch(form, /phrase-progress|<select name="status"/);
});
