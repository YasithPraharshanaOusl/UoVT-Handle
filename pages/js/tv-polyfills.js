// Fills in browser features that 2020-2021 Smart TV browsers (Chromium 68-79) do not have yet, so the student pages
// can use them freely. It runs first in <head> (server.js) and does nothing in a modern browser.
// It also adds the class "no-flex-gap" to <html> when the browser ignores `gap` on flex containers;
// lib/legacy-css.js writes the matching spacing rules for that class.
(function fillInOldBrowsers() {
    'use strict';
    var root = typeof window !== 'undefined' ? window : this;

    function define(target, name, value) {
        if (!target || typeof target[name] !== 'undefined') return;
        try { Object.defineProperty(target, name, { value: value, configurable: true, writable: true }); } catch (error) { target[name] = value; }
    }

    if (typeof root.globalThis === 'undefined') root.globalThis = root;
    if (typeof root.queueMicrotask !== 'function') root.queueMicrotask = function (task) { Promise.resolve().then(task); };

    define(Object, 'fromEntries', function (entries) {
        var out = {};
        for (var pair of entries) out[pair[0]] = pair[1];
        return out;
    });
    define(Object, 'hasOwn', function (object, key) { return Object.prototype.hasOwnProperty.call(Object(object), key); });

    function flatten(list, depth, out) {
        for (var i = 0; i < list.length; i += 1) {
            if (Array.isArray(list[i]) && depth > 0) flatten(list[i], depth - 1, out);
            else if (i in list) out.push(list[i]);
        }
        return out;
    }
    define(Array.prototype, 'flat', function (depth) { return flatten(this, depth === undefined ? 1 : Number(depth), []); });
    define(Array.prototype, 'flatMap', function (callback, thisArg) { return flatten(Array.prototype.map.call(this, callback, thisArg), 1, []); });
    function at(index) {
        var length = this.length >>> 0, n = Math.trunc(Number(index)) || 0;
        if (n < 0) n += length;
        return n < 0 || n >= length ? undefined : this[n];
    }
    define(Array.prototype, 'at', at);
    define(String.prototype, 'at', at);

    define(String.prototype, 'replaceAll', function (search, replacement) {
        if (search instanceof RegExp) {
            if (!search.global) throw new TypeError('replaceAll must be called with a global RegExp');
            return this.replace(search, replacement);
        }
        var text = String(this), needle = String(search);
        if (typeof replacement === 'function') {
            return text.replace(new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), replacement);
        }
        return text.split(needle).join(String(replacement));
    });
    define(String.prototype, 'matchAll', function (pattern) {
        var expression = pattern instanceof RegExp ? new RegExp(pattern.source, pattern.flags.indexOf('g') < 0 ? pattern.flags + 'g' : pattern.flags) : new RegExp(pattern, 'g');
        var found = [], match;
        while ((match = expression.exec(String(this)))) {
            found.push(match);
            if (match[0] === '') expression.lastIndex += 1;
        }
        return found[Symbol.iterator]();
    });

    define(Promise, 'allSettled', function (promises) {
        return Promise.all(Array.prototype.map.call(promises, function (promise) {
            return Promise.resolve(promise).then(
                function (value) { return { status: 'fulfilled', value: value }; },
                function (reason) { return { status: 'rejected', reason: reason }; });
        }));
    });

    // DOM
    if (typeof Element !== 'undefined') {
        define(Element.prototype, 'replaceChildren', function () {
            while (this.firstChild) this.removeChild(this.firstChild);
            if (arguments.length) this.append.apply(this, arguments);
        });
        define(Element.prototype, 'toggleAttribute', function (name, force) {
            var has = this.hasAttribute(name);
            var next = force === undefined ? !has : !!force;
            if (next && !has) this.setAttribute(name, '');
            else if (!next && has) this.removeAttribute(name);
            return next;
        });
    }
    if (typeof DocumentFragment !== 'undefined') define(DocumentFragment.prototype, 'replaceChildren', Element.prototype.replaceChildren);
    if (typeof HTMLFormElement !== 'undefined') {
        define(HTMLFormElement.prototype, 'requestSubmit', function (submitter) {
            if (this.checkValidity && !this.checkValidity()) { if (this.reportValidity) this.reportValidity(); return; }
            var event;
            try { event = new Event('submit', { bubbles: true, cancelable: true }); } catch (error) { event = document.createEvent('Event'); event.initEvent('submit', true, true); }
            if (submitter) event.submitter = submitter;
            if (this.dispatchEvent(event)) this.submit();
        });
    }

    // "3 days ago", "tomorrow" ... in English (the pages call it for the bell and the dashboard; other languages fall back to dates).
    if (typeof Intl !== 'undefined' && !Intl.RelativeTimeFormat) {
        Intl.RelativeTimeFormat = function RelativeTimeFormat(locale, options) { this.auto = !!options && options.numeric === 'auto'; };
        Intl.RelativeTimeFormat.prototype.format = function (value, unit) {
            unit = String(unit).replace(/s$/, '');
            value = Number(value);
            if (this.auto) {
                if (value === 0) return unit === 'day' ? 'today' : unit === 'second' ? 'now' : 'this ' + unit;
                if (unit === 'day' && Math.abs(value) === 1) return value > 0 ? 'tomorrow' : 'yesterday';
                if (Math.abs(value) === 1 && unit !== 'second' && unit !== 'minute' && unit !== 'hour') return (value > 0 ? 'next ' : 'last ') + unit;
            }
            var count = Math.abs(value), label = count + ' ' + unit + (count === 1 ? '' : 's');
            return value < 0 ? label + ' ago' : 'in ' + label;
        };
    }

    // Remote controls. Smart TV browsers often report the arrow keys and OK with a key code only (event.key empty or
    // "Unidentified") and give Back a code of its own. This listener runs before every other keydown listener and
    // repairs the event, so the other scripts can keep reading event.key. Back closes an open panel first; with nothing
    // open it is left alone and the browser goes back a page as usual.
    var KEY_BY_CODE = { 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown', 13: 'Enter', 27: 'Escape' };
    var KEY_BY_NAME = { Left: 'ArrowLeft', Right: 'ArrowRight', Up: 'ArrowUp', Down: 'ArrowDown', Esc: 'Escape', Spacebar: ' ' };
    var BACK_CODES = { 4: true, 166: true, 461: true, 10009: true }; // Android, Chrome, LG webOS, Samsung Tizen
    var BACK_NAMES = { BrowserBack: true, GoBack: true, XF86Back: true };
    var PANELS = '#libraryDetails:not([hidden]), #bellPanel:not([hidden]), .site-preference-panel:not([hidden]), .support-panel:not([hidden]), .student-shortcuts-shade:not([hidden]), .tv-select-shade:not([hidden]), .tv-keypad-shade:not([hidden])';
    function setKey(event, key) {
        try { Object.defineProperty(event, 'key', { value: key, configurable: true }); } catch (error) { /* read-only here: leave it */ }
    }
    if (typeof window.addEventListener === 'function') {
        window.addEventListener('keydown', function (event) {
            var key = event.key, code = event.keyCode;
            if (BACK_NAMES[key] || BACK_CODES[code]) {
                var panel = document.querySelector(PANELS);
                if (!panel) return;
                event.preventDefault();
                event.stopImmediatePropagation();
                var target = panel.contains(document.activeElement) ? document.activeElement : panel;
                try { target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true })); } catch (error) { /* no synthetic keys here */ }
                return;
            }
            if (KEY_BY_NAME[key]) setKey(event, KEY_BY_NAME[key]);
            else if ((!key || key === 'Unidentified') && KEY_BY_CODE[code]) setKey(event, KEY_BY_CODE[code]);
        }, true);
    }

    // Does this browser put space between flex items with `gap`? (Chromium before 84 does not.)
    try {
        var probe = document.createElement('div');
        probe.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
        probe.appendChild(document.createElement('div'));
        probe.appendChild(document.createElement('div'));
        document.documentElement.appendChild(probe);
        var spaced = probe.scrollHeight === 1;
        document.documentElement.removeChild(probe);
        if (!spaced) document.documentElement.classList.add('no-flex-gap');
    } catch (error) { /* no layout yet: keep the default */ }
})();
