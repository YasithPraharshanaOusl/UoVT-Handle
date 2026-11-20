// The semester buttons of /account/learn: only the tab LINKS may be wired. The library frame (#library) and the menu list
// carry data-semester as well; wiring them made every click inside the library set the semester back to the first one
// and cancel the click of every resource link.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const script = readFileSync(new URL('../pages/js/library.js', import.meta.url), 'utf8');
const page = readFileSync(new URL('../pages/account.jsx', import.meta.url), 'utf8');

test('the semester handler is wired to links only', () => {
    assert.match(script, /querySelectorAll\('a\[data-semester\]'\)/);
    assert.doesNotMatch(script, /querySelectorAll\('\[data-semester\]'\)/);
});

test('the page really has other elements with data-semester (why the selector must name the tag)', () => {
    assert.match(page, /<main class="content portal-content" id="library" data-category="[^"]*" data-semester=/);
    assert.match(page, /<ul id="menuCategories" data-semester=/);
});
