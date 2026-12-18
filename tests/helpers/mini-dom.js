// A very small page for the student scripts that only need elements, events and focus (student-kit.js, tv-keypad.js).
// Events travel the way they do in a browser: window -> document -> parents -> target (capture), then back up (bubble),
// and preventDefault, stopPropagation and stopImmediatePropagation do what their names say. It is not a browser: it knows
// only the few selectors, attributes and methods those scripts use.
import vm from 'node:vm';

export class Evt {
    constructor(type, init = {}) {
        this.type = type;
        this.bubbles = Boolean(init.bubbles);
        this.cancelable = init.cancelable !== false;
        Object.assign(this, init);
        this.defaultPrevented = false;
        this.stopped = false;
        this.stoppedNow = false;
    }
    preventDefault() { if (this.cancelable) this.defaultPrevented = true; }
    stopPropagation() { this.stopped = true; }
    stopImmediatePropagation() { this.stopped = true; this.stoppedNow = true; }
}

const words = value => String(value || '').split(/\s+/).filter(Boolean);

function matchesCompound(element, compound) {
    const tag = /^[a-zA-Z][\w-]*/.exec(compound);
    if (tag && element.tagName !== tag[0].toUpperCase()) return false;
    for (const id of compound.matchAll(/#([\w-]+)/g)) if (element.id !== id[1]) return false;
    for (const name of compound.matchAll(/\.([\w-]+)/g)) if (!words(element.className).includes(name[1])) return false;
    for (const attribute of compound.matchAll(/\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g)) {
        const wanted = attribute[2] ?? attribute[3] ?? attribute[4];
        if (!element.hasAttribute(attribute[1])) return false;
        if (wanted !== undefined && element.getAttribute(attribute[1]) !== wanted) return false;
    }
    return true;
}

export class El {
    constructor(doc, tag) {
        this.ownerDocument = doc;
        this.tagName = tag.toUpperCase();
        this.children = [];
        this.parentNode = null;
        this.attributes = {};
        this.listeners = {};
        this.className = '';
        this.hidden = false;
        this.disabled = false;
        this.readOnly = false;
        this.value = '';
        this.form = null;
        this.style = {};
        this._text = '';
        const self = this;
        this.classList = {
            add: (...names) => { self.className = [...new Set([...words(self.className), ...names])].join(' '); },
            remove: (...names) => { self.className = words(self.className).filter(name => !names.includes(name)).join(' '); },
            contains: name => words(self.className).includes(name),
            toggle: (name, force) => { const has = words(self.className).includes(name); const next = force === undefined ? !has : Boolean(force); if (next) self.classList.add(name); else self.classList.remove(name); return next; }
        };
    }
    get id() { return this.attributes.id || ''; }
    set id(value) { this.attributes.id = String(value); }
    get type() { return this.attributes.type || (this.tagName === 'INPUT' ? 'text' : ''); }
    set type(value) { this.attributes.type = String(value); }
    get textContent() { return this.children.length ? this.children.map(child => child.textContent).join('') : this._text; }
    set textContent(value) { this._text = String(value); this.children = []; }
    get firstChild() { return this.children[0] || null; }
    get offsetParent() { for (let node = this; node; node = node.parentNode) if (node.hidden) return null; return this.parentNode; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    getAttribute(name) { return name in this.attributes ? this.attributes[name] : null; }
    hasAttribute(name) { return name in this.attributes; }
    appendChild(child) { if (child.parentNode) child.parentNode.removeChild(child); child.parentNode = this; this.children.push(child); this._text = ''; return child; }
    removeChild(child) { const at = this.children.indexOf(child); if (at >= 0) this.children.splice(at, 1); child.parentNode = null; return child; }
    focus() {
        const doc = this.ownerDocument;
        if (doc.activeElement === this) return;
        doc.activeElement = this;
        this.dispatchEvent(new Evt('focusin', { bubbles: true }));
    }
    blur() { if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = this.ownerDocument.body; }
    select() {}
    click() { this.dispatchEvent(new Evt('click', { bubbles: true })); }
    addEventListener(type, fn, capture) { (this.listeners[type] = this.listeners[type] || []).push({ fn, capture: capture === true || (capture && capture.capture === true) }); }
    dispatchEvent(event) { return this.ownerDocument.dispatch(this, event); }
    matches(selector) { return selector.split(',').some(part => matchesCompound(this, part.trim())); }
    querySelectorAll(selector) { const found = []; const walk = node => { for (const child of node.children) { if (child.matches(selector)) found.push(child); walk(child); } }; walk(this); return found; }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

/**
 * A page and the window around it. `scripts` are run in order, like <script> tags.
 * Options: secure (window.isSecureContext), clipboard (navigator.clipboard stand-in), copyWorks (document.execCommand('copy') result), storage (an object with
 * getItem/setItem, or 'blocked' for a browser that throws), fetchImpl.
 */
export function createPage({ secure = true, clipboard, copyWorks = true, storage = {}, fetchImpl, tvMode = false } = {}) {
    const timers = [];
    const doc = { listeners: {}, commands: [], parentNode: null, readyState: 'complete' };
    const win = { listeners: {}, parentNode: null };
    doc.createElement = tag => new El(doc, tag);
    doc.body = new El(doc, 'body');
    doc.documentElement = new El(doc, 'html');
    doc.activeElement = doc.body;
    doc.addEventListener = (type, fn, capture) => { (doc.listeners[type] = doc.listeners[type] || []).push({ fn, capture: capture === true }); };
    doc.getElementById = id => { const walk = node => { for (const child of node.children) { if (child.id === id) return child; const inner = walk(child); if (inner) return inner; } return null; }; return walk(doc.body); };
    doc.querySelectorAll = selector => doc.body.querySelectorAll(selector);
    doc.querySelector = selector => doc.body.querySelector(selector);
    doc.execCommand = command => { doc.commands.push(command); return copyWorks; };
    doc.dispatch = (target, event) => {
        event.target = target;
        const path = [];
        for (let node = target; node; node = node.parentNode) path.push(node);
        path.push(doc, win);
        const call = (node, phase) => {
            for (const listener of [...(node.listeners[event.type] || [])]) {
                if (phase === 'capture' && !listener.capture) continue;
                if (phase === 'bubble' && listener.capture) continue;
                listener.fn.call(node, event);
                if (event.stoppedNow) return;
            }
        };
        const above = path.slice(1).reverse();
        for (const node of above) { call(node, 'capture'); if (event.stopped) return !event.defaultPrevented; }
        call(target, 'target');
        if (event.stopped) return !event.defaultPrevented;
        if (event.bubbles) for (const node of path.slice(1)) { call(node, 'bubble'); if (event.stopped) break; }
        return !event.defaultPrevented;
    };
    doc.window = win;
    const stored = new Map();
    const localStorage = storage === 'blocked'
        ? { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } }
        : { getItem: key => (stored.has(key) ? stored.get(key) : null), setItem: (key, value) => { stored.set(key, String(value)); }, ...storage };
    const copied = [];
    const navigator = clipboard === undefined ? {} : { clipboard: { writeText: async text => { if (clipboard === 'denied') throw new Error('denied'); copied.push(text); } } };
    Object.assign(win, {
        window: win, document: doc, navigator, localStorage, isSecureContext: secure, console: { error() {}, log() {} },
        Event: Evt, Object, Array, String, Number, Math, JSON, Promise, Set, Map, Date, RegExp, Error,
        setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: () => {},
        fetch: fetchImpl || (async () => ({ ok: true, status: 200, json: async () => ({}) })),
        addEventListener: (type, fn, capture) => { (win.listeners[type] = win.listeners[type] || []).push({ fn, capture: capture === true }); },
        dispatchEvent: event => doc.dispatch(win, event)
    });
    // the window is the top of every event path, so it needs the same shape as an element for dispatch()
    win.ownerDocument = doc;
    const context = vm.createContext(win);
    if (tvMode) doc.body.classList.add('is-tv-focus');
    return {
        window: win, document: doc, timers, copied, stored,
        run(code) { vm.runInContext(code, context); },
        make(tag, props = {}) { const element = doc.createElement(tag); Object.assign(element, props); return element; },
        key(key, init = {}) { const target = doc.activeElement || doc.body; const event = new Evt('keydown', { key, bubbles: true, ...init }); target.dispatchEvent(event); return event; },
        type(input, text) { input.value = text; input.dispatchEvent(new Evt('input', { bubbles: true })); }
    };
}
