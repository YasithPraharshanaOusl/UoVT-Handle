// Typing a search with a TV remote: in TV view, pressing OK on a search box opens a big on-screen keypad with the
// recent searches on top (and the arrow keys stay inside it). It is used by the dashboard, library and Public page search
// boxes. A real keyboard still works: type straight into the box, or type while the keypad is open.
//   OK on a search box that has not been typed in -> keypad     Search -> fills the box and searches
//   Cancel / Back / Escape -> closes without changing anything  Recent search -> searches for it at once
(function tvKeypad() {
    'use strict';
    var kit = window.ullmsKit;
    if (!kit) return;

    var KEYS = 'abcdefghijklmnopqrstuvwxyz0123456789-.\'&'.split(''); // 40 keys: 10 across, 4 down
    var MAX_LENGTH = 80;
    var shade = null, display = null, recentBox = null, grid = null;
    var draft = '', target = null, typedIn = null;

    function inTvMode() { return !!document.body && document.body.classList.contains('is-tv-focus'); }
    function isSearchBox(element) {
        return !!element && element.tagName === 'INPUT' && element.type === 'search' && !element.disabled && !element.readOnly;
    }
    function isOpen() { return !!shade && !shade.hidden; }

    function make(tag, className, text) {
        var element = document.createElement(tag);
        if (className) element.className = className;
        if (text !== undefined) element.textContent = text;
        return element;
    }
    function button(label, data, className, ariaLabel) {
        var element = make('button', className || 'tv-key', label);
        element.type = 'button';
        for (var name in data) if (Object.prototype.hasOwnProperty.call(data, name)) element.setAttribute('data-' + name, data[name]);
        if (ariaLabel) element.setAttribute('aria-label', ariaLabel);
        return element;
    }

    function build() {
        if (shade) return;
        shade = make('div', 'tv-keypad-shade');
        shade.hidden = true;
        shade.setAttribute('role', 'dialog');
        shade.setAttribute('aria-modal', 'true');
        shade.setAttribute('aria-label', 'Type your search');
        var panel = make('div', 'tv-keypad');
        display = make('div', 'tv-keypad-display');
        display.setAttribute('aria-live', 'polite');
        recentBox = make('div', 'tv-keypad-recent');
        grid = make('div', 'tv-keypad-grid');
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', 'Letters and numbers');
        KEYS.forEach(function (key) { grid.appendChild(button(key.toUpperCase(), { key: key }, 'tv-key', key)); });
        var actions = make('div', 'tv-keypad-actions');
        actions.appendChild(button('Space', { act: 'space' }, 'tv-key tv-key-wide'));
        actions.appendChild(button('⌫ Delete', { act: 'delete' }, 'tv-key tv-key-wide'));
        actions.appendChild(button('Clear', { act: 'clear' }, 'tv-key tv-key-wide'));
        actions.appendChild(button('Cancel', { act: 'cancel' }, 'tv-key tv-key-wide'));
        actions.appendChild(button('Search', { act: 'search' }, 'tv-key tv-key-wide tv-key-go'));
        panel.appendChild(display);
        panel.appendChild(recentBox);
        panel.appendChild(grid);
        panel.appendChild(actions);
        shade.appendChild(panel);
        document.body.appendChild(shade);

        shade.addEventListener('click', onClick);
        shade.addEventListener('keydown', onKeydown);
    }

    function showDraft() {
        display.textContent = draft;
        display.classList.toggle('is-empty', !draft);
        if (!draft) display.textContent = 'Type to search';
        display.setAttribute('aria-label', draft ? 'Search for ' + draft : 'Search box is empty');
    }

    function showRecent() {
        while (recentBox.firstChild) recentBox.removeChild(recentBox.firstChild);
        var terms = kit.recentSearches();
        recentBox.hidden = !terms.length;
        if (!terms.length) return;
        recentBox.appendChild(make('span', 'tv-keypad-recent-title', 'Recent'));
        terms.slice(0, 6).forEach(function (term) { recentBox.appendChild(button(term, { recent: term }, 'tv-key tv-key-recent')); });
        recentBox.appendChild(button('Forget', { act: 'forget' }, 'tv-key tv-key-recent tv-key-forget', 'Forget recent searches'));
    }

    function add(text) {
        if (draft.length + text.length > MAX_LENGTH) return;
        draft += text;
        showDraft();
    }

    function open(input) {
        if (isOpen()) return;
        build();
        target = input;
        draft = String(input.value || '').slice(0, MAX_LENGTH);
        showDraft();
        showRecent();
        shade.hidden = false;
        document.body.classList.add('tv-keypad-open');
        // leave the real box so the TV's own keyboard does not open on top of this one
        if (typeof input.blur === 'function') input.blur();
        var first = shade.querySelector('[data-key="a"]');
        if (first) first.focus();
    }

    function close(commit) {
        if (!isOpen()) return;
        var input = target;
        shade.hidden = true;
        document.body.classList.remove('tv-keypad-open');
        target = null;
        if (!input) return;
        if (commit) {
            input.value = draft;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            kit.rememberSearch(draft);
            var form = input.form;
            if (form && String(form.method).toLowerCase() === 'get') {
                if (typeof form.requestSubmit === 'function') form.requestSubmit(); else form.submit();
                return;
            }
        }
        if (typeof input.focus === 'function') input.focus();
        // after a search, OK on the box carries on as it always did (the library moves down to the results);
        // after Cancel, OK opens the keypad again
        typedIn = commit ? input : null;
    }

    function onClick(event) {
        var element = event.target;
        while (element && element !== shade && !(element.getAttribute && (element.hasAttribute('data-key') || element.hasAttribute('data-act') || element.hasAttribute('data-recent')))) element = element.parentNode;
        if (!element || element === shade) return;
        if (element.hasAttribute('data-key')) { add(element.getAttribute('data-key')); return; }
        if (element.hasAttribute('data-recent')) { draft = element.getAttribute('data-recent'); showDraft(); close(true); return; }
        var act = element.getAttribute('data-act');
        if (act === 'space') { if (draft && draft.charAt(draft.length - 1) !== ' ') add(' '); }
        else if (act === 'delete') { draft = draft.slice(0, -1); showDraft(); }
        else if (act === 'clear') { draft = ''; showDraft(); }
        else if (act === 'cancel') close(false);
        else if (act === 'search') close(true);
        else if (act === 'forget') { kit.forgetSearches(); showRecent(); var go = shade.querySelector('[data-act="search"]'); if (go) go.focus(); }
    }

    function onKeydown(event) {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(false); return; }
        if (event.key === 'Tab') {
            var items = Array.prototype.slice.call(shade.querySelectorAll('button')).filter(function (item) { return !item.hidden && item.offsetParent !== null; });
            if (!items.length) return;
            var at = items.indexOf(document.activeElement);
            var next = event.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : (at === items.length - 1 ? 0 : at + 1);
            event.preventDefault();
            items[next].focus();
            return;
        }
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        // a keyboard works here too
        if (event.key === 'Backspace') { event.preventDefault(); draft = draft.slice(0, -1); showDraft(); return; }
        if (event.key.length === 1 && /[A-Za-z0-9\-.'&]/.test(event.key)) { event.preventDefault(); add(event.key.toLowerCase()); }
    }

    // ----- opening it -----
    document.addEventListener('focusin', function (event) { if (isSearchBox(event.target) && typedIn === event.target) typedIn = null; }, true);
    document.addEventListener('input', function (event) { if (isSearchBox(event.target)) typedIn = event.target; }, true);

    // OK on a search box nobody has typed in. Registered first (capture), so the page's own Enter handling does not also run.
    window.addEventListener('keydown', function (event) {
        if (isOpen() || !inTvMode() || !isSearchBox(event.target)) return;
        if (event.key !== 'Enter' || typedIn === event.target) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        open(event.target);
    }, true);

    // The pointer of a magic remote: a click on the box opens it too.
    document.addEventListener('click', function (event) {
        if (isOpen() || !inTvMode() || !isSearchBox(event.target) || typedIn === event.target) return;
        event.preventDefault();
        open(event.target);
    }, true);

    window.ullmsKeypad = { open: open, close: close, isOpen: isOpen };
})();
