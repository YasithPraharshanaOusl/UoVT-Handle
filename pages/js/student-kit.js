// Small helpers the student pages share (Public page, dashboard, library, the TV keypad): window.ullmsKit.
//   copyText(text)            -> Promise<boolean>   copy that also works on TV browsers (plain http, no clipboard permission)
//   sendJson(method, url, body) -> Promise<{ ok, status, data }>   same-origin call with the session cookie
//   say(message)              short message at the bottom of the screen (read out by screen readers)
//   recentSearches() / rememberSearch(term) / forgetSearches()   the last searches on this device
(function studentKit() {
    'use strict';
    if (window.ullmsKit) return;

    var RECENT_KEY = 'ullms-recent-searches';
    var RECENT_LIMIT = 8;

    function readList() {
        try {
            var list = JSON.parse(window.localStorage.getItem(RECENT_KEY));
            return Array.isArray(list) ? list.filter(function (item) { return typeof item === 'string' && item; }).slice(0, RECENT_LIMIT) : [];
        } catch (error) { return []; }
    }
    function writeList(list) {
        try { window.localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_LIMIT))); } catch (error) { /* private mode: nothing is kept */ }
    }

    // <datalist id="recentSearches"> gives every browser the "recent searches" drop-down for free
    function fillLists() {
        var lists = document.querySelectorAll('datalist#recentSearches');
        var terms = readList();
        for (var i = 0; i < lists.length; i += 1) {
            while (lists[i].firstChild) lists[i].removeChild(lists[i].firstChild);
            for (var j = 0; j < terms.length; j += 1) {
                var option = document.createElement('option');
                option.value = terms[j];
                lists[i].appendChild(option);
            }
        }
    }

    function legacyCopy(text) {
        var before = document.activeElement;
        var area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0';
        document.body.appendChild(area);
        area.focus();
        area.select();
        var copied = false;
        try { copied = document.execCommand('copy'); } catch (error) { copied = false; }
        document.body.removeChild(area);
        if (before && typeof before.focus === 'function') before.focus();
        return copied;
    }

    var toast = null, toastTimer = 0;
    var kit = {
        copyText: function (text) {
            if (navigator.clipboard && window.isSecureContext) {
                return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
            }
            return Promise.resolve(legacyCopy(text));
        },
        sendJson: function (method, url, body) {
            return fetch(url, {
                method: method,
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: body === undefined ? undefined : JSON.stringify(body)
            }).then(function (response) {
                return response.json().catch(function () { return {}; }).then(function (data) { return { ok: response.ok, status: response.status, data: data }; });
            });
        },
        say: function (message) {
            if (!toast) {
                toast = document.createElement('div');
                toast.className = 'kit-toast';
                toast.setAttribute('role', 'status');
                toast.setAttribute('aria-live', 'polite');
                document.body.appendChild(toast);
            }
            toast.textContent = message;
            toast.classList.add('is-shown');
            window.clearTimeout(toastTimer);
            toastTimer = window.setTimeout(function () { toast.classList.remove('is-shown'); }, 3200);
        },
        recentSearches: readList,
        rememberSearch: function (term) {
            term = String(term || '').replace(/\s+/g, ' ').trim().slice(0, 80);
            if (term.length < 2) return;
            var lower = term.toLowerCase();
            writeList([term].concat(readList().filter(function (item) { return item.toLowerCase() !== lower; })));
            fillLists();
        },
        forgetSearches: function () { writeList([]); fillLists(); }
    };
    window.ullmsKit = kit;

    // A search made with the normal Search button (or the Enter key of a keyboard) is remembered too.
    document.addEventListener('submit', function (event) {
        var form = event.target;
        var field = form && form.querySelector ? form.querySelector('input[type="search"][name="q"]') : null;
        if (field) kit.rememberSearch(field.value);
    }, true);
    // The library filters while you type and has no form: remember the term when the box is left.
    document.addEventListener('change', function (event) {
        var field = event.target;
        if (field && field.id === 'resourceSearch') kit.rememberSearch(field.value);
    }, true);

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fillLists); else fillLists();
})();
