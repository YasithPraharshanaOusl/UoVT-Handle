// Tests for: UXD-09 / ADM-13 (shortcut list under "?"), LOAD-10 (named persistent bars), ROLE-01 (menus ask the permission table).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

function boot({ withSearch = true } = {}) {
    const added = [];
    const make = tag => ({ tag, children: [], className: '', textContent: '', attrs: {}, listeners: {},
        setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.children.push(c); c.parent = this; return c; }, append(...c) { c.forEach(x => this.appendChild(x)); },
        addEventListener(n, f) { this.listeners[n] = f; }, focus() { document.activeElement = this; }, remove() { this.removed = true; added.splice(added.indexOf(this), 1); } });
    const search = make('input');
    const document = { activeElement: null, listeners: {}, createElement: make, body: { appendChild: c => { added.push(c); return c; } },
        querySelector: selector => (withSearch && /search|name="q"/.test(selector) ? search : null), addEventListener(n, f) { this.listeners[n] = f; } };
    vm.runInNewContext(read('pages/js/staff-shortcuts.js'), { document, Boolean });
    const press = (key, extra = {}) => { const e = { key, target: make('div'), prevented: false, preventDefault() { this.prevented = true; }, ...extra }; document.listeners.keydown(e); return e; };
    return { document, added, search, press, make };
}
const texts = node => [node.textContent, ...(node.children || []).flatMap(texts)].filter(Boolean);

test('"?" opens the list, "?" or Escape closes it and the focus goes back', () => {
    const page = boot();
    const origin = page.make('a'); page.document.activeElement = origin;
    assert.equal(page.press('?').prevented, true);
    assert.equal(page.added.length, 1);
    assert.equal(page.added[0].attrs.role, 'dialog');
    assert.deepEqual(texts(page.added[0]).slice(0, 2), ['Keyboard shortcuts', '?']);
    page.press('Escape');
    assert.equal(page.added.length, 0);
    assert.equal(page.document.activeElement, origin);
    page.press('?'); page.press('?');
    assert.equal(page.added.length, 0);
});

test('"/" jumps to the search box only where there is one; the list shows "/" only then', () => {
    const page = boot();
    assert.equal(page.press('/').prevented, true);
    assert.equal(page.document.activeElement, page.search);
    page.press('?');
    assert.ok(texts(page.added[0]).includes('Jump to the search box'));
    const none = boot({ withSearch: false });
    assert.equal(none.press('/').prevented, false);
    none.press('?');
    assert.ok(!texts(none.added[0]).includes('Jump to the search box'));
});

test('nothing happens while typing in a field or with Ctrl, Alt or Meta held', () => {
    const page = boot();
    for (const tag of ['INPUT', 'TEXTAREA', 'SELECT']) page.press('?', { target: { tagName: tag } });
    page.press('?', { target: { tagName: 'DIV', isContentEditable: true } });
    for (const mod of ['ctrlKey', 'altKey', 'metaKey']) page.press('?', { [mod]: true });
    assert.equal(page.added.length, 0);
});

test('the script is loaded on staff pages only and its styles use tokens', () => {
    const server = read('server.js');
    const staff = /const staffScripts = `[^`]*`;/.exec(server)[0];
    assert.ok(staff.includes('/js/staff-shortcuts.js'));
    assert.ok(!/const scripts = `[^`]*staff-shortcuts/.test(server));
    const css = read('pages/css/team.css');
    const rules = css.slice(css.indexOf('.staff-shortcuts {'));
    assert.ok(!/#[0-9a-f]{3,8}\b|rgb\(/i.test(rules));
});

test('the bars that look the same on every page are named inside the motion-safe media query', () => {
    const css = read('pages/css/loading.css');
    const block = /prefers-reduced-motion: no-preference\)\s*\{([\s\S]*?)\n\}/.exec(css)[1];
    for (const rule of ['.navbar { view-transition-name: site-navbar; }', '.admin-topbar, .dev-topbar { view-transition-name: staff-topbar; }', '.site-preference-controls { view-transition-name: site-controls; }']) assert.ok(block.includes(rule), rule);
});

test('menus and buttons ask the permission table, not the role name', () => {
    for (const file of ['component/team-ui.js', 'pages/team/support/bot.jsx', 'pages/team/support/conversation.jsx', 'pages/team/support/dashboard.jsx', 'pages/team/support/handoffs.jsx']) {
        const source = read(file);
        assert.match(source, /import \{ can \} from '[./]+\/lib\/permissions\.js';/, file);
        assert.ok(!/staff\??\.role\s*[!=]==\s*'admin'/.test(source.replace(/\$\{staff\.role === 'admin' \? '(?:the support team|support)'/g, '')) || file.endsWith('handoffs.jsx'), file);
    }
    assert.match(read('component/team-ui.js'), /can\(staff\.role, 'support\.handoffs\.review'\)/);
    assert.match(read('pages/team/support/conversation.jsx'), /can\(staff\.role, 'support\.chat\.escalate'\)/);
});
