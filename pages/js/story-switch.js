// About page: a two-button switch for the founder story. Without JavaScript both languages stay on the page (English first);
// with it, the language saved in the site settings ('ullms-language') is shown and the buttons change it.
(function () {
    function init() {
    var box = document.querySelector('.info-story');
    if (!box) return;
    var sw = box.querySelector('.info-story-switch');
    var blocks = box.querySelectorAll('.info-story-text');
    if (!sw || !blocks.length) return;
    var buttons = sw.querySelectorAll('button');

    function show(lang) {
        for (var i = 0; i < blocks.length; i++) blocks[i].hidden = blocks[i].getAttribute('lang') !== lang;
        for (var j = 0; j < buttons.length; j++) buttons[j].setAttribute('aria-pressed', String(buttons[j].getAttribute('data-story-lang') === lang));
    }

    var saved = 'en';
    try { saved = localStorage.getItem('ullms-language') === 'si' ? 'si' : 'en'; } catch (error) { /* blocked storage: English */ }
    for (var k = 0; k < buttons.length; k++) {
        buttons[k].addEventListener('click', function () { show(this.getAttribute('data-story-lang')); });
    }
    sw.hidden = false;
    show(saved);
    }

    // The story arrives with the page text from the API: start now if it is already there, else when it is in.
    if (document.querySelector('.info-story')) init();
    else document.addEventListener('site-main-ready', init);
})();
