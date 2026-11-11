// About, Services and Contact: the page is only a frame; its text comes from GET /api/site-content?page=...
// The answer is the finished <main> block, built on the server from the admin's text (escaped, links checked), so it is put in
// as markup. When it is in, a 'site-main-ready' event tells the scripts that need the new content (the story switch).
(function loadSiteMain() {
    var shell = document.getElementById('siteMain');
    if (!shell || !window.fetch) return;
    var page = shell.getAttribute('data-site-page');

    function failed() {
        var status = shell.querySelector('.site-main-status');
        if (status) status.textContent = 'This page could not be loaded. Please reload.';
        shell.removeAttribute('aria-busy');
    }

    fetch('/api/site-content?page=' + encodeURIComponent(page), { headers: { Accept: 'application/json' } })
        .then(function (response) { return response.ok ? response.json() : null; })
        .then(function (answer) {
            if (!answer || answer.page !== page || typeof answer.html !== 'string' || !answer.html) return failed();
            shell.outerHTML = answer.html;
            document.dispatchEvent(new Event('site-main-ready'));
        })
        .catch(failed);
})();
