// Tests for: SPA-13 "G then I / D / B" go-to keys on the support pages (staff-shortcuts.js).
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../pages/js/staff-shortcuts.js', import.meta.url), 'utf8');
const MENU = 'nav[aria-label="Support pages"]';

// A small fake page. `links` are the hrefs that the support menu holds (null = a page with no support menu).
function boot({ links = ['/team/support', '/team/support/dashboard', '/team/support/bot'] } = {}) {
    let clock = 1000;
    const clicked = [];
    const added = [];
    const make = tag => ({ tag, children: [], className: '', textContent: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; },
        appendChild(c) { this.children.push(c); return c; }, append(...c) { c.forEach(x => this.appendChild(x)); }, addEventListener() {}, focus() {},
        remove() { added.splice(added.indexOf(this), 1); } });
    const document = {
        activeElement: null, listeners: {}, createElement: make, body: { appendChild: c => { added.push(c); return c; } },
        querySelector(selector) {
            if (selector === MENU) return links ? make('nav') : null;
            const match = /^nav\[aria-label="Support pages"\] a\[href="([^"]+)"\]$/.exec(selector);
            return match && links && links.includes(match[1]) ? { click: () => clicked.push(match[1]) } : null;
        },
        addEventListener(name, fn) { this.listeners[name] = fn; }
    };
    vm.runInNewContext(source, { document, Boolean, String, Object, Date: { now: () => clock } });
    const press = (key, extra = {}) => { const e = { key, target: make('div'), prevented: false, preventDefault() { this.prevented = true; }, ...extra }; document.listeners.keydown(e); return e; };
    return { press, clicked, added, wait: ms => { clock += ms; } };
}
const texts = node => [node.textContent, ...(node.children || []).flatMap(texts)].filter(Boolean);

test('G then I, D or B clicks the matching link of the support menu (so the loader and the page change behave as for a click)', () => {
    const page = boot();
    page.press('g'); assert.equal(page.press('i').prevented, true);
    page.press('g'); page.press('d');
    page.press('G'); page.press('B');
    assert.deepEqual(page.clicked, ['/team/support', '/team/support/dashboard', '/team/support/bot']);
});

test('the second key must come within 1.5 seconds and be one of the three; nothing else is remembered', () => {
    const page = boot();
    page.press('i'); assert.deepEqual(page.clicked, [], 'I alone does nothing');
    page.press('g'); page.wait(1600); page.press('i'); assert.deepEqual(page.clicked, [], 'too late');
    page.press('g'); page.press('x'); page.press('i'); assert.deepEqual(page.clicked, [], 'another key cancels the wait');
    page.press('g'); page.wait(1400); page.press('b'); assert.deepEqual(page.clicked, ['/team/support/bot']);
    page.press('b'); assert.deepEqual(page.clicked, ['/team/support/bot'], 'the wait is used up after one go');
});

test('off while typing, with Ctrl, Alt, Meta or Shift held, and while the list is open', () => {
    const page = boot();
    page.press('g', { target: { tagName: 'TEXTAREA' } }); page.press('i', { target: { tagName: 'TEXTAREA' } });
    page.press('g', { ctrlKey: true }); page.press('i');
    page.press('g', { shiftKey: true }); page.press('i');
    page.press('g'); page.press('i', { altKey: true });
    assert.deepEqual(page.clicked, []);
    page.press('?'); page.press('g'); page.press('i');
    assert.deepEqual(page.clicked, [], 'the open list takes the keys');
});

test('a page without the support menu (admin, developer, hub) ignores G, and its list shows no go-to rows', () => {
    const page = boot({ links: null });
    page.press('g'); page.press('i');
    assert.deepEqual(page.clicked, []);
    page.press('?');
    assert.ok(!texts(page.added[0]).some(text => text.startsWith('G then')));
});

test('the list names each go-to key that has a link on the page, before the Esc row', () => {
    const page = boot();
    page.press('?');
    const shown = texts(page.added[0]);
    assert.deepEqual(shown.slice(shown.indexOf('G then I')), ['G then I', 'Go to Inbox', 'G then D', 'Go to Dashboard', 'G then B', 'Go to Bot and replies', 'Esc', 'Close this list', 'Close']);
    const partial = boot({ links: ['/team/support'] });
    partial.press('g'); partial.press('b');
    assert.deepEqual(partial.clicked, [], 'no link, no jump');
    partial.press('?');
    assert.ok(!texts(partial.added[0]).includes('G then B'));
});

test('the real support menu holds the three links and the label that the keys look for', () => {
    const ui = readFileSync(new URL('../component/team-ui.js', import.meta.url), 'utf8');
    assert.ok(ui.includes('aria-label="Support pages"'));
    for (const href of ['/team/support', '/team/support/dashboard', '/team/support/bot']) assert.ok(ui.includes(`'${href}'`), href);
});
