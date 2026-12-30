// Icon buttons need their name on screen at once: show each control's title on hover and keyboard focus.
(() => {
    const shell = document.querySelector('[data-translator-page="phrases"]');
    if (!shell) return;
    const tip = document.createElement('div');
    tip.className = 'pl-tip';
    tip.setAttribute('aria-hidden', 'true'); // Controls already carry an accessible name.
    tip.hidden = true;
    let owner = null, title = '';
    function hide() {
        // Give the title back unless the control changed it while the tip was open.
        if (owner && !owner.getAttribute('title')) owner.setAttribute('title', title);
        owner = null;
        tip.hidden = true;
    }
    function show(el) {
        if (el === owner) return;
        hide();
        const text = el?.getAttribute('title');
        if (!text) return;
        owner = el;
        title = text;
        el.setAttribute('title', ''); // Stops the slower native tooltip appearing on top.
        tip.textContent = text;
        (el.closest('dialog[open]') || shell).append(tip);
        tip.hidden = false;
        const box = el.getBoundingClientRect(), size = tip.getBoundingClientRect();
        const left = Math.min(Math.max(box.left + box.width / 2 - size.width / 2, 8), innerWidth - size.width - 8);
        const below = box.bottom + 8;
        tip.style.left = left + 'px';
        tip.style.top = (below + size.height > innerHeight - 4 ? box.top - size.height - 8 : below) + 'px';
    }
    const target = node => node instanceof Element ? node.closest('button,a,summary,label[title]') : null;
    shell.addEventListener('pointerover', event => {
        if (event.pointerType === 'touch') return;
        const el = target(event.target);
        if (el !== owner) { hide(); if (el) show(el); }
    });
    shell.addEventListener('pointerout', event => {
        if (owner && !owner.contains(event.relatedTarget)) hide();
    });
    shell.addEventListener('focusin', event => {
        const el = target(event.target);
        if (el?.matches(':focus-visible')) show(el);
    });
    shell.addEventListener('focusout', hide);
    shell.addEventListener('click', hide, true);
    document.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
    window.addEventListener('scroll', hide, true);
    document.addEventListener('phrase:leaving', hide);
})();
