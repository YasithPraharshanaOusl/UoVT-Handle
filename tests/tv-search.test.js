// Searching on a TV: pages/js/student-kit.js (recent searches, copy that works on a TV browser, the short message) and
// pages/js/tv-keypad.js (the on-screen keypad that opens when OK is pressed on a search box). Run in a very small fake page
// (tests/helpers/mini-dom.js) that sends events the way a browser does.
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPage, Evt } from './helpers/mini-dom.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
// Values made by a script inside the fake window have that window's own Array and Object; copy them before comparing.
const plain = value => JSON.parse(JSON.stringify(value));

function pageWith(options = {}) {
    const page = createPage(options);
    page.run(read('pages/js/student-kit.js'));
    page.run(read('pages/js/tv-keypad.js'));
    return page;
}

// a search box inside a GET form (the dashboard, the Public page), or on its own (the library)
function searchBox(page, { inForm = true, name = 'q' } = {}) {
    const input = page.make('input');
    input.type = 'search';
    input.setAttribute('name', name);
    input.counts = { input: 0, change: 0, enter: 0 };
    input.addEventListener('input', () => { input.counts.input += 1; });
    input.addEventListener('change', () => { input.counts.change += 1; });
    input.addEventListener('keydown', event => { if (event.key === 'Enter') input.counts.enter += 1; });
    if (inForm) {
        const form = page.make('form');
        form.method = 'get';
        form.sent = [];
        form.requestSubmit = () => { form.sent.push('requestSubmit'); form.dispatchEvent(new Evt('submit', { bubbles: true })); };
        form.submit = () => { form.sent.push('submit'); };
        form.appendChild(input);
        input.form = form;
        page.document.body.appendChild(form);
        input.formElement = form;
    } else page.document.body.appendChild(input);
    return input;
}
const shadeOf = page => page.document.querySelector('.tv-keypad-shade');
const keyButton = (page, key) => shadeOf(page).querySelector(`[data-key="${key}"]`);
const actionButton = (page, act) => shadeOf(page).querySelector(`[data-act="${act}"]`);
const typeOnKeypad = (page, text) => { for (const ch of text) keyButton(page, ch).click(); };
const displayOf = page => shadeOf(page).querySelector('.tv-keypad-display');

// ---------- student-kit.js ----------
test('recent searches: trimmed, at least two letters, newest first, no repeats, eight at most', () => {
    const page = pageWith();
    const kit = page.window.ullmsKit;
    assert.deepEqual(plain(kit.recentSearches()), []);
    kit.rememberSearch('  maths   one ');
    kit.rememberSearch('a');
    kit.rememberSearch('');
    kit.rememberSearch(null);
    assert.deepEqual(plain(kit.recentSearches()), ['maths one'], 'spaces are tidied, one letter is not worth keeping');
    kit.rememberSearch('Algebra');
    kit.rememberSearch('MATHS ONE');
    assert.deepEqual(plain(kit.recentSearches()), ['MATHS ONE', 'Algebra'], 'the same words in other letters move to the front');
    for (let n = 1; n <= 10; n += 1) kit.rememberSearch('term ' + n);
    assert.equal(kit.recentSearches().length, 8);
    assert.equal(kit.recentSearches()[0], 'term 10');
    kit.rememberSearch('x'.repeat(200));
    assert.equal(kit.recentSearches()[0].length, 80);
    kit.forgetSearches();
    assert.deepEqual(plain(kit.recentSearches()), []);
});

test('recent searches survive a browser that blocks storage or holds something else under the key', () => {
    const blocked = pageWith({ storage: 'blocked' });
    assert.deepEqual(plain(blocked.window.ullmsKit.recentSearches()), []);
    assert.doesNotThrow(() => blocked.window.ullmsKit.rememberSearch('maths'));
    assert.doesNotThrow(() => blocked.window.ullmsKit.forgetSearches());
    for (const bad of ['not json', '{"a":1}', '[1,2,null,"ok",""]']) {
        const page = createPage({ storage: { getItem: () => bad } });
        page.run(read('pages/js/student-kit.js'));
        assert.deepEqual(plain(page.window.ullmsKit.recentSearches()), bad === '[1,2,null,"ok",""]' ? ['ok'] : []);
    }
});

test('the datalist of a page is filled with the recent searches, and again when they change', () => {
    const page = createPage();
    const list = page.make('datalist');
    list.setAttribute('id', 'recentSearches');
    page.document.body.appendChild(list);
    page.window.localStorage.setItem('ullms-recent-searches', JSON.stringify(['one', 'two']));
    page.run(read('pages/js/student-kit.js'));
    assert.deepEqual(list.children.map(option => option.value), ['one', 'two']);
    page.window.ullmsKit.rememberSearch('three');
    assert.deepEqual(list.children.map(option => option.value), ['three', 'one', 'two']);
    page.window.ullmsKit.forgetSearches();
    assert.equal(list.children.length, 0);
});

test('a search made with the normal button, or left in the library box, is remembered too', () => {
    const page = pageWith();
    const input = searchBox(page);
    input.value = 'physics';
    input.formElement.dispatchEvent(new Evt('submit', { bubbles: true }));
    assert.deepEqual(plain(page.window.ullmsKit.recentSearches()), ['physics']);
    const other = page.make('input');
    other.setAttribute('id', 'resourceSearch');
    other.type = 'search';
    page.document.body.appendChild(other);
    other.value = 'chemistry';
    other.dispatchEvent(new Evt('change', { bubbles: true }));
    assert.deepEqual(plain(page.window.ullmsKit.recentSearches()), ['chemistry', 'physics']);
    const unrelated = page.make('input');
    unrelated.setAttribute('id', 'somethingElse');
    page.document.body.appendChild(unrelated);
    unrelated.value = 'secret';
    unrelated.dispatchEvent(new Evt('change', { bubbles: true }));
    assert.ok(!page.window.ullmsKit.recentSearches().includes('secret'), 'only the search boxes are remembered');
    const formWithoutSearch = page.make('form');
    formWithoutSearch.appendChild(page.make('input'));
    page.document.body.appendChild(formWithoutSearch);
    assert.doesNotThrow(() => formWithoutSearch.dispatchEvent(new Evt('submit', { bubbles: true })));
});

test('copy: the clipboard where the page may use it, the older way on a TV (plain http, or a refusal), and an honest answer', async () => {
    const secure = pageWith({ clipboard: 'ok' });
    assert.equal(await secure.window.ullmsKit.copyText('https://a.example'), true);
    assert.deepEqual(secure.copied, ['https://a.example']);
    assert.deepEqual(secure.document.commands, [], 'the older way is not used when it is not needed');

    const refused = pageWith({ clipboard: 'denied' });
    assert.equal(await refused.window.ullmsKit.copyText('https://b.example'), true, 'a refusal falls back to select-and-copy');
    assert.deepEqual(refused.document.commands, ['copy']);

    const plainHttp = pageWith({ secure: false, clipboard: 'ok' });
    assert.equal(await plainHttp.window.ullmsKit.copyText('https://c.example'), true);
    assert.deepEqual(plainHttp.copied, [], 'navigator.clipboard is not used on a page that is not secure');
    assert.deepEqual(plainHttp.document.commands, ['copy']);

    const noApi = pageWith({ copyWorks: false });
    assert.equal(await noApi.window.ullmsKit.copyText('https://d.example'), false, 'when nothing works it says so');
    assert.equal(noApi.document.body.children.some(node => node.tagName === 'TEXTAREA'), false, 'the helper box is removed again');
});

test('the older copy keeps the focus where it was (the arrow keys of a remote carry on from the same button)', async () => {
    const page = pageWith({ secure: false });
    const button = page.make('button');
    page.document.body.appendChild(button);
    button.focus();
    await page.window.ullmsKit.copyText('https://e.example');
    assert.equal(page.document.activeElement, button);
});

test('sendJson: a same-origin call with the session cookie, and an answer that is not JSON is an empty one', async () => {
    const calls = [];
    const page = pageWith({ fetchImpl: async (url, options) => { calls.push({ url, options }); return url === '/bad' ? { ok: false, status: 500, json: async () => { throw new Error('html'); } } : { ok: true, status: 201, json: async () => ({ reported: true }) }; } });
    const good = await page.window.ullmsKit.sendJson('POST', '/api/resource-report', { resourceId: 4 });
    assert.deepEqual(plain(good), { ok: true, status: 201, data: { reported: true } });
    assert.equal(calls[0].options.method, 'POST');
    assert.equal(calls[0].options.credentials, 'same-origin');
    assert.equal(calls[0].options.headers['Content-Type'], 'application/json');
    assert.equal(calls[0].options.body, '{"resourceId":4}');
    const bad = await page.window.ullmsKit.sendJson('DELETE', '/bad');
    assert.deepEqual(plain(bad), { ok: false, status: 500, data: {} });
    assert.equal(calls[1].options.body, undefined);
});

test('the short message: one element, read out by screen readers, shown and hidden again', () => {
    const page = pageWith();
    page.window.ullmsKit.say('Link copied.');
    const toast = page.document.body.children.find(node => node.className.includes('kit-toast'));
    assert.ok(toast);
    assert.equal(toast.getAttribute('role'), 'status');
    assert.equal(toast.getAttribute('aria-live'), 'polite');
    assert.equal(toast.textContent, 'Link copied.');
    assert.ok(toast.classList.contains('is-shown'));
    page.window.ullmsKit.say('Second one.');
    assert.equal(page.document.body.children.filter(node => node.className.includes('kit-toast')).length, 1, 'the same element is used again');
    assert.equal(toast.textContent, 'Second one.');
    page.timers.at(-1).fn();
    assert.equal(toast.classList.contains('is-shown'), false);
});

test('the kit can be loaded twice without doing anything twice', () => {
    const page = pageWith();
    const kit = page.window.ullmsKit;
    page.run(read('pages/js/student-kit.js'));
    assert.equal(page.window.ullmsKit, kit);
    const input = searchBox(page);
    input.value = 'once';
    input.formElement.dispatchEvent(new Evt('submit', { bubbles: true }));
    assert.deepEqual(plain(kit.recentSearches()), ['once']);
});

// ---------- tv-keypad.js ----------
test('on a computer or phone nothing changes: OK on a search box is an ordinary Enter and a click is an ordinary click', () => {
    const page = pageWith({ tvMode: false });
    const input = searchBox(page);
    input.focus();
    const enter = page.key('Enter');
    assert.equal(enter.defaultPrevented, false);
    assert.equal(input.counts.enter, 1);
    assert.equal(shadeOf(page), null);
    const click = new Evt('click', { bubbles: true });
    input.dispatchEvent(click);
    assert.equal(click.defaultPrevented, false);
    assert.equal(shadeOf(page), null);
});

test('on a TV, OK on a search box opens the keypad: dialog, 40 keys, five actions, the first key in focus, the box left', () => {
    const page = pageWith({ tvMode: true });
    const input = searchBox(page);
    input.focus();
    const enter = page.key('Enter');
    assert.equal(enter.defaultPrevented, true);
    assert.equal(input.counts.enter, 0, 'the page\'s own Enter handling does not also run');
    const shade = shadeOf(page);
    assert.ok(shade && shade.hidden === false);
    assert.equal(shade.getAttribute('role'), 'dialog');
    assert.equal(shade.getAttribute('aria-modal'), 'true');
    assert.equal(shade.querySelectorAll('[data-key]').length, 40);
    assert.deepEqual(shade.querySelectorAll('[data-act]').map(button => button.getAttribute('data-act')), ['space', 'delete', 'clear', 'cancel', 'search']);
    assert.ok(page.document.body.classList.contains('tv-keypad-open'));
    assert.equal(page.document.activeElement, keyButton(page, 'a'));
    assert.notEqual(page.document.activeElement, input, 'the TV\'s own keyboard must not open on top of this one');
    assert.equal(displayOf(page).textContent, 'Type to search');
    assert.ok(displayOf(page).classList.contains('is-empty'));
    assert.equal(page.window.ullmsKeypad.isOpen(), true);
});

test('the keys: letters, digits, space (never doubled or first), delete, clear; the box shows what was typed', () => {
    const page = pageWith({ tvMode: true });
    const input = searchBox(page);
    input.focus();
    page.key('Enter');
    actionButton(page, 'space').click();
    assert.equal(displayOf(page).textContent, 'Type to search', 'a space on an empty box is ignored');
    typeOnKeypad(page, 'ma');
    actionButton(page, 'space').click();
    actionButton(page, 'space').click();
    typeOnKeypad(page, 'th5');
    assert.equal(displayOf(page).textContent, 'ma th5');
    assert.equal(displayOf(page).classList.contains('is-empty'), false);
    actionButton(page, 'delete').click();
    assert.equal(displayOf(page).textContent, 'ma th');
    actionButton(page, 'clear').click();
    assert.equal(displayOf(page).textContent, 'Type to search');
    actionButton(page, 'delete').click();
    assert.equal(displayOf(page).textContent, 'Type to search', 'delete on nothing does nothing');
    for (let n = 0; n < 90; n += 1) keyButton(page, 'z').click();
    assert.equal(displayOf(page).textContent.length, 80, 'as long as the search box allows');
    assert.equal(input.value, '', 'the box itself is not touched until Search');
});

test('Search fills the box, tells the page (input and change), remembers it and submits a GET form', () => {
    const page = pageWith({ tvMode: true });
    const input = searchBox(page);
    input.focus();
    page.key('Enter');
    typeOnKeypad(page, 'maths');
    actionButton(page, 'search').click();
    assert.equal(input.value, 'maths');
    assert.deepEqual([input.counts.input, input.counts.change], [1, 1], 'a page that filters while you type sees the new value');
    assert.deepEqual(plain(page.window.ullmsKit.recentSearches()), ['maths']);
    assert.deepEqual(input.formElement.sent, ['requestSubmit']);
    assert.equal(shadeOf(page).hidden, true);
    assert.equal(page.document.body.classList.contains('tv-keypad-open'), false);
    assert.equal(page.window.ullmsKeypad.isOpen(), false);
});

test('a form that is not GET is not sent for the student; older browsers without requestSubmit use submit()', () => {
    const post = pageWith({ tvMode: true });
    const inPost = searchBox(post);
    inPost.formElement.method = 'post';
    inPost.focus();
    post.key('Enter');
    typeOnKeypad(post, 'ab');
    actionButton(post, 'search').click();
    assert.equal(inPost.value, 'ab');
    assert.deepEqual(inPost.formElement.sent, [], 'a POST form is for the student to send');
    assert.equal(post.document.activeElement, inPost, 'the box has the focus again');

    const old = pageWith({ tvMode: true });
    const inOld = searchBox(old);
    inOld.formElement.requestSubmit = undefined;
    inOld.focus();
    old.key('Enter');
    typeOnKeypad(old, 'cd');
    actionButton(old, 'search').click();
    assert.deepEqual(inOld.formElement.sent, ['submit']);
});

test('a box without a form (the library) is filled and keeps the focus; the next OK goes on to the page, as it always did', () => {
    const page = pageWith({ tvMode: true });
    const input = searchBox(page, { inForm: false });
    input.focus();
    page.key('Enter');
    typeOnKeypad(page, 'law');
    actionButton(page, 'search').click();
    assert.equal(input.value, 'law');
    assert.equal(page.document.activeElement, input);
    const again = page.key('Enter');
    assert.equal(again.defaultPrevented, false, 'the keypad does not open a second time right after a search');
    assert.equal(input.counts.enter, 1, 'the page\'s own handler (move down to the results) gets this OK');
    assert.equal(shadeOf(page).hidden, true);
});

test('Cancel changes nothing and the next OK opens the keypad again; Escape does the same as Cancel', () => {
    const page = pageWith({ tvMode: true });
    const input = searchBox(page, { inForm: false });
    input.value = 'keep';
    input.focus();
    page.key('Enter');
    assert.equal(displayOf(page).textContent, 'keep', 'the keypad starts with the words that are in the box');
    typeOnKeypad(page, 'x');
    actionButton(page, 'cancel').click();
    assert.equal(input.value, 'keep');
    assert.equal(page.document.activeElement, input);
    assert.deepEqual(plain(page.window.ullmsKit.recentSearches()), []);
    page.key('Enter');
    assert.equal(shadeOf(page).hidden, false);
    const escape = page.key('Escape');
    assert.equal(escape.defaultPrevented, true);
    assert.equal(shadeOf(page).hidden, true);
    assert.equal(input.value, 'keep');
    assert.equal(page.document.activeElement, input);
    page.key('Enter');
    assert.equal(shadeOf(page).hidden, false, 'after Escape OK opens it again as well');
});

test('recent searches are chips on top; one press searches for it; Forget clears them', () => {
    const page = pageWith({ tvMode: true });
    page.window.ullmsKit.rememberSearch('algebra');
    page.window.ullmsKit.rememberSearch('maths');
    const input = searchBox(page);
    input.focus();
    page.key('Enter');
    const chips = shadeOf(page).querySelectorAll('[data-recent]');
    assert.deepEqual(chips.map(chip => chip.getAttribute('data-recent')), ['maths', 'algebra']);
    assert.equal(shadeOf(page).querySelector('.tv-keypad-recent').hidden, false);
    actionButton(page, 'forget').click();
    assert.deepEqual(plain(page.window.ullmsKit.recentSearches()), []);
    assert.equal(shadeOf(page).querySelector('.tv-keypad-recent').hidden, true);
    assert.equal(page.document.activeElement, actionButton(page, 'search'), 'the focus moves on to a button that is still there');
    actionButton(page, 'cancel').click();

    page.window.ullmsKit.rememberSearch('physics');
    input.value = '';
    input.focus();
    page.window.ullmsKeypad.close(false);
    page.key('Enter');
    shadeOf(page).querySelector('[data-recent="physics"]').click();
    assert.equal(input.value, 'physics');
    assert.deepEqual(input.formElement.sent, ['requestSubmit']);
    assert.equal(shadeOf(page).hidden, true);
});

test('only six recent searches are offered on the keypad', () => {
    const page = pageWith({ tvMode: true });
    for (let n = 1; n <= 8; n += 1) page.window.ullmsKit.rememberSearch('term ' + n);
    const input = searchBox(page);
    input.focus();
    page.key('Enter');
    assert.equal(shadeOf(page).querySelectorAll('[data-recent]').length, 6);
});

test('a box that has been typed in is left alone: OK goes to the page (a real keyboard, or a search already made)', () => {
    const page = pageWith({ tvMode: true });
    const input = searchBox(page);
    input.focus();
    page.type(input, 'ab');
    const enter = page.key('Enter');
    assert.equal(enter.defaultPrevented, false);
    assert.equal(input.counts.enter, 1);
    assert.equal(shadeOf(page), null, 'the keypad was never built');
    // moving away and coming back makes it a fresh box again
    const other = page.make('button');
    page.document.body.appendChild(other);
    other.focus();
    input.focus();
    page.key('Enter');
    assert.equal(shadeOf(page).hidden, false);
});

test('a click on the search box (the pointer of a magic remote) opens it too, but not twice', () => {
    const page = pageWith({ tvMode: true });
    const input = searchBox(page);
    const click = new Evt('click', { bubbles: true });
    input.dispatchEvent(click);
    assert.equal(click.defaultPrevented, true);
    assert.equal(shadeOf(page).hidden, false);
    const second = new Evt('click', { bubbles: true });
    input.dispatchEvent(second);
    assert.equal(shadeOf(page).querySelectorAll('[data-key]').length, 40, 'still one keypad');
    assert.equal(page.document.body.children.filter(node => node.className.includes('tv-keypad-shade')).length, 1);
});

test('only a search box that can be typed in opens it', () => {
    const page = pageWith({ tvMode: true });
    const plain = page.make('input');
    plain.type = 'text';
    page.document.body.appendChild(plain);
    plain.focus();
    page.key('Enter');
    assert.equal(shadeOf(page), null, 'a text box keeps the browser\'s own keyboard');
    for (const flag of ['disabled', 'readOnly']) {
        const locked = searchBox(page, { inForm: false });
        locked[flag] = true;
        locked.focus();
        page.key('Enter');
        assert.equal(shadeOf(page), null, flag);
    }
});

test('a keyboard works inside the keypad, and the arrow keys and Tab stay inside it', () => {
    const page = pageWith({ tvMode: true });
    const input = searchBox(page, { inForm: false });
    input.focus();
    page.key('Enter');
    page.key('M');
    page.key('a');
    page.key('-');
    page.key('!');
    page.key('a', { ctrlKey: true });
    assert.equal(displayOf(page).textContent, 'ma-', 'letters are made small, other symbols and shortcuts are ignored');
    const backspace = page.key('Backspace');
    assert.equal(backspace.defaultPrevented, true);
    assert.equal(displayOf(page).textContent, 'ma');
    const buttons = shadeOf(page).querySelectorAll('button');
    keyButton(page, 'a').focus();
    page.key('Tab', { shiftKey: true });
    assert.equal(page.document.activeElement, buttons[buttons.length - 1], 'Shift+Tab from the first key goes to the last button');
    page.key('Tab');
    assert.equal(page.document.activeElement, buttons[0], 'Tab from the last goes back to the first');
    page.key('Tab');
    assert.equal(page.document.activeElement, buttons[1]);
    assert.ok(buttons.includes(page.document.activeElement), 'the focus never leaves the keypad');
});

test('the keypad is built once and shows the right words each time', () => {
    const page = pageWith({ tvMode: true });
    const first = searchBox(page, { inForm: false });
    first.value = 'one';
    first.focus();
    page.key('Enter');
    actionButton(page, 'cancel').click();
    const second = searchBox(page, { inForm: false });
    second.value = 'two';
    second.focus();
    page.key('Enter');
    assert.equal(displayOf(page).textContent, 'two');
    assert.equal(page.document.body.children.filter(node => node.className.includes('tv-keypad-shade')).length, 1);
    typeOnKeypad(page, 's');
    actionButton(page, 'search').click();
    assert.equal(second.value, 'twos');
    assert.equal(first.value, 'one', 'the other box was not changed');
});

test('the scripts are loaded in an order that works, and every class they use is in student-kit.css', () => {
    const css = read('pages/css/student-kit.css');
    for (const name of ['kit-toast', 'is-shown', 'tv-keypad-shade', 'tv-keypad', 'tv-keypad-display', 'is-empty', 'tv-keypad-recent', 'tv-keypad-recent-title', 'tv-keypad-grid', 'tv-keypad-actions', 'tv-key', 'tv-key-wide', 'tv-key-go', 'tv-key-recent', 'tv-key-forget', 'tv-keypad-open']) {
        assert.ok(css.includes('.' + name), name + ' is styled');
    }
    assert.match(css, /\.tv-keypad-shade\[hidden\] \{ display: none; \}/);
    assert.match(css, /z-index: 3100/, 'above the select dialog of the TV mode (3000)');
    assert.match(css, /\.tv-keypad \.tv-key:focus \{[^}]*outline: 4px solid/, 'the arrow keys always show where they are');
    // it needs the kit; without it the script does nothing instead of failing
    const bare = createPage({ tvMode: true });
    assert.doesNotThrow(() => bare.run(read('pages/js/tv-keypad.js')));
    assert.equal(bare.window.ullmsKeypad, undefined);
    // the TV navigation keeps the arrow keys inside it
    for (const file of ['pages/js/tv-dpad.js', 'pages/js/portal-menu.js']) assert.match(read(file), /\.tv-keypad-shade:not\(\[hidden\]\)/, file);
});
