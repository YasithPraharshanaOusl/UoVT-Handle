// The student Public resources page (lib/public-resources.js). The page already works as plain HTML; this adds:
//   - the menus apply their choice by themselves (the Apply button stays for anyone who wants it)
//   - Pin / Copy link / Report on each link, with the same /api calls the library uses
//   - a click on Open is counted, like in the library
(function publicPage() {
    'use strict';
    var kit = window.ullmsKit;
    var form = document.querySelector('.public-filters[data-auto-submit]');
    var list = document.querySelector('.public-page');
    if (!kit || !list) return;

    // ----- menus apply when changed -----
    // A keyboard moving through a closed menu changes it on every key press, so wait until the choice has settled.
    if (form) {
        var timer = 0;
        var apply = function () { if (typeof form.requestSubmit === 'function') form.requestSubmit(); else form.submit(); };
        form.addEventListener('change', function (event) {
            if (!event.target || event.target.tagName !== 'SELECT') return;
            window.clearTimeout(timer);
            timer = window.setTimeout(apply, 450);
        });
        form.addEventListener('submit', function () { window.clearTimeout(timer); });
    }

    function cardOf(element) {
        var card = element;
        while (card && card !== list && !(card.classList && card.classList.contains('public-card'))) card = card.parentNode;
        return card && card.classList && card.classList.contains('public-card') ? card : null;
    }

    function setBusy(button, busy) { button.disabled = busy; }

    // ----- actions -----
    list.addEventListener('click', function (event) {
        var button = event.target;
        while (button && button !== list && button.nodeType === 1 && !(button.hasAttribute('data-pin') || button.hasAttribute('data-copy') || button.hasAttribute('data-report') || button.hasAttribute('data-open'))) button = button.parentNode;
        if (!button || button === list || button.nodeType !== 1) return;
        var card = cardOf(button);
        if (!card) return;
        var id = Number(card.getAttribute('data-resource-id'));
        var title = card.querySelector('strong') ? card.querySelector('strong').textContent : 'This link';

        if (button.hasAttribute('data-open')) {
            if (id) fetch('/api/resource-click', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resourceId: id }) }).catch(function () {});
            return;
        }

        if (button.hasAttribute('data-copy')) {
            var open = card.querySelector('a[data-open]');
            if (!open) return;
            kit.copyText(open.href).then(function (copied) {
                button.textContent = copied ? 'Copied ✓' : 'Copy failed';
                kit.say(copied ? 'Link copied.' : 'The link could not be copied. Open it and copy the address.');
                window.setTimeout(function () { button.textContent = 'Copy link'; }, 2200);
            });
            return;
        }

        if (!id) return;

        if (button.hasAttribute('data-pin')) {
            var shouldPin = button.getAttribute('aria-pressed') !== 'true';
            setBusy(button, true);
            kit.sendJson(shouldPin ? 'POST' : 'DELETE', '/api/student-pins', { resourceId: id }).then(function (result) {
                if (!result.ok) throw new Error((result.data && result.data.error) || 'The Pin Board could not be updated.');
                button.setAttribute('aria-pressed', String(shouldPin));
                button.classList.toggle('is-pinned', shouldPin);
                button.textContent = shouldPin ? '★ Pinned' : '☆ Pin';
                kit.say(shouldPin ? title + ' is on your Pin Board.' : title + ' was removed from your Pin Board.');
            }).catch(function (error) { kit.say(error.message); }).then(function () {
                setBusy(button, false);
                button.focus();
            });
            return;
        }

        if (button.hasAttribute('data-report')) {
            setBusy(button, true);
            kit.sendJson('POST', '/api/resource-report', { resourceId: id }).then(function (result) {
                if (!result.ok) throw new Error((result.data && result.data.error) || 'The report could not be sent.');
                button.textContent = '✓ Reported';
                button.setAttribute('aria-label', 'Reported, thank you');
                button.title = 'Reported, thank you';
                kit.say(result.data && result.data.already ? 'You already reported this link. The admins have it.' : 'Thank you. The admins have been told that ' + title + ' does not open.');
                var next = card.querySelector('.public-copy') || card.querySelector('a[data-open]');
                if (next) next.focus();
            }).catch(function (error) {
                kit.say(error.message);
                setBusy(button, false);
                button.focus();
            });
        }
    });
})();
