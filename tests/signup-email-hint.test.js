// Sign-up e-mail suggestion: the index number turns into an address on the home university domain, only for the home campus, only when asked for.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const DOMAIN = 'university.example';
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

// The script run with no page around it: it only offers its rule (window.ullmsEmailFromIndex).
function rule() {
    const sandbox = { window: {}, document: { getElementById: () => null, querySelector: () => null } };
    vm.runInNewContext(read('pages/js/signup-email-hint.js'), sandbox);
    return sandbox.window.ullmsEmailFromIndex;
}

test('the index number becomes the campus address', () => {
    const suggest = rule();
    assert.equal(suggest('BST/20/B1/18', DOMAIN), 'bst20b118@university.example');
    assert.equal(suggest('20456879', DOMAIN), '20456879@university.example');
    assert.equal(suggest('  bst/20/b1/18 ', DOMAIN), 'bst20b118@university.example', 'spaces and small letters do not matter');
    assert.equal(suggest('IT-21-005', DOMAIN), 'it21005@university.example', 'hyphens go too');
});

test('with no domain set (HOME_EMAIL_DOMAIN empty) nothing is suggested', () => {
    const suggest = rule();
    for (const domain of ['', '  ', null, undefined, 'nodot', '-bad.edu']) assert.equal(suggest('BST/20/B1/18', domain), '', JSON.stringify(domain));
});

test('nothing is suggested for an index number the sign-up would refuse', () => {
    const suggest = rule();
    for (const bad of ['', '  ', 'ab', '/20/21', 'BST 20 B1', 'BST/20/<b>', 'a'.repeat(40), null, undefined]) assert.equal(suggest(bad, DOMAIN), '', JSON.stringify(bad));
});

test('the page piece: a button under the e-mail box, home campus only, filled only when pressed', () => {
    const markup = read('component/signup.comp.jsx');
    assert.match(markup, /data-email-suggest[^>]*hidden/, 'hidden until there is something to suggest');
    assert.match(markup, /data-email-suggest-use/);
    assert.match(markup, /Suggested: <button/, 'one short line: the address itself is the link');
    assert.doesNotMatch(markup, /email-suggest-note/, 'no extra boxes or notes');
    assert.match(markup, /signup-email-hint\.js/);
    const script = read('pages/js/signup-email-hint.js');
    assert.match(script, /dataset\.home === '1'/, 'checks the chosen campus');
    assert.match(script, /addEventListener\('click'/, 'fills only on a press');
    assert.doesNotMatch(script, /email\.value\s*=\s*suggest/, 'never fills by itself');
    assert.match(read('pages/js/organization-selector.js'), /dataset\.home = '1'/, 'the campus list marks the home option');
    assert.match(read('pages/account.jsx'), /signup-email-hint\.css/);
});

test('the suggestion shows, hides and fills like the page says', () => {
    // A tiny page: three fields, the box and its button.
    const listeners = {};
    const make = extra => ({ value: '', hidden: false, dataset: {}, textContent: '', listeners: {}, addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }, dispatchEvent(event) { (this.listeners[event.type] || []).forEach(fn => fn(event)); }, focus() {}, ...extra });
    const index = make(); const email = make(); const button = make();
    const university = make({ selectedOptions: [{ dataset: { home: '1' } }] });
    const box = make({ dataset: { domain: DOMAIN }, querySelector: selector => (selector === '[data-email-suggest-use]' ? button : null) });
    const byId = { universityIndexNo: index, universityEmail: email, universityId: university };
    const win = { addEventListener(type, fn) { (listeners[type] ||= []).push(fn); } };
    class FakeEvent { constructor(type) { this.type = type; } }
    const sandbox = { window: win, Event: FakeEvent, document: { getElementById: id => byId[id] || null, querySelector: sel => (sel === '[data-email-suggest]' ? box : null) } };
    vm.runInNewContext(read('pages/js/signup-email-hint.js'), sandbox);

    assert.equal(box.hidden, true, 'nothing before an index number is typed');
    index.value = 'BST/20/B1/18'; index.dispatchEvent({ type: 'input' });
    assert.equal(box.hidden, false);
    assert.equal(button.textContent, 'bst20b118@university.example');
    assert.equal(email.value, '', 'not filled until pressed');

    button.listeners.click[0]();
    assert.equal(email.value, 'bst20b118@university.example');
    assert.equal(box.hidden, true, 'once it is the address, the suggestion goes');

    email.value = 'me@gmail.com'; email.dispatchEvent({ type: 'input' });
    assert.equal(box.hidden, false, 'a different address does not stop the offer');

    university.selectedOptions = [{ dataset: {} }]; university.dispatchEvent({ type: 'change' });
    assert.equal(box.hidden, true, 'another campus removes the suggestion');
    university.selectedOptions = []; university.dispatchEvent({ type: 'change' });
    assert.equal(box.hidden, true, 'no campus chosen: nothing');
});
