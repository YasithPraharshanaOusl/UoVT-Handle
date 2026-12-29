/* Quick jumps follow the actual rendered categories, including cached/API refreshes. */
(function () {
    const shell = document.querySelector('.portal-sidebar > .sidebar-scroll-shell');
    if (!shell) return;
    const scroller = shell.querySelector('.sidebar-fold');
    const rail = shell.querySelector('.sidebar-dot-rail');
    const library = shell.querySelector('.sidebar-library');
    if (!scroller || !rail || !library) return;
    const desktop = matchMedia('(min-width: 901px)');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const definitions = [
        ['Overview', () => shell.querySelector('.sidebar-nav-zone > ul a')],
        ['Library', () => category(/^(timetable|lecture videos?|lecture notes?)$/i)],
        ['Notes', () => category(/^(short notes?|kuppi (?:classes|sessions)|කුප්පි සැසි)$/i)],
        ['Papers', () => category(/past paper|student handbook|other documents|other session/i)],
        ['Pin Board', () => shell.querySelector('#menuPins')],
        ['Account', () => shell.querySelector('.sidebar-account-zone > .sidebar-eyebrow')]
    ];
    function category(pattern) {
        if (!library.open) return null;
        return Array.from(library.querySelectorAll('a[data-category]')).find(a => pattern.test((a.dataset.label || '').trim())) || null;
    }
    const entries = definitions.map(([label, resolve]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.dotTarget = label.toLowerCase().replace(/ /g, '-');
        button.setAttribute('aria-label', 'Jump to ' + label);
        button.setAttribute('aria-controls', scroller.id);
        const indicator = document.createElement('span');
        indicator.className = 'sidebar-dot-indicator';
        indicator.setAttribute('aria-hidden', 'true');
        const tip = document.createElement('span');
        tip.className = 'sidebar-dot-tooltip';
        tip.textContent = label;
        tip.setAttribute('aria-hidden', 'true');
        button.append(indicator, tip);
        rail.append(button);
        return {button, resolve};
    });
    let frame = 0, pending = null, lockTimer = 0, initialReveal = false;
    function unlock() { pending = null; clearTimeout(lockTimer); schedule(); }
    function activate(entry) {
        entries.forEach(e => {
            e.button.classList.toggle('is-active', e === entry);
            if (e === entry) e.button.setAttribute('aria-current', 'location');
            else e.button.removeAttribute('aria-current');
        });
    }
    function position(target) {
        return target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    }
    function sync() {
        frame = 0;
        const visible = entries.filter(e => {
            e.target = e.resolve();
            e.button.hidden = !e.target || e.target.offsetParent === null || !e.target.getClientRects().length;
            return !e.button.hidden;
        });
        const max = scroller.scrollHeight - scroller.clientHeight;
        const enabled = desktop.matches && max > 8 && visible.length > 1 && scroller.clientHeight > 0;
        if (!enabled && rail.contains(document.activeElement)) scroller.focus({preventScroll:true});
        rail.hidden = !desktop.matches;
        rail.setAttribute('aria-hidden', String(!enabled));
        rail.inert = !enabled;
        shell.classList.toggle('can-scroll-top', desktop.matches && scroller.scrollTop > 4);
        shell.classList.toggle('can-scroll-bottom', desktop.matches && max - scroller.scrollTop > 6);
        shell.classList.toggle('has-dot-rail', enabled);
        if (!enabled) { pending = null; activate(null); return; }
        visible.sort((a,b) => position(a.target) - position(b.target));
        if (pending && visible.includes(pending.entry) && performance.now() < pending.until) {
            activate(pending.entry); return;
        }
        pending = null;
        let current = visible[0];
        if (scroller.scrollTop <= 4) current = visible[0];
        else if (scroller.scrollTop >= max - 6) current = visible[visible.length - 1];
        else for (const e of visible) {
            if (e.target.getBoundingClientRect().top <= scroller.getBoundingClientRect().top + scroller.clientHeight * .32) current = e;
        }
        activate(current);
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(sync); }
    entries.forEach(entry => entry.button.addEventListener('click', () => {
        const target = entry.resolve();
        if (!target) return;
        const top = Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, position(target) - 16));
        pending = {entry, top, until: performance.now() + 450};
        clearTimeout(lockTimer);
        lockTimer = setTimeout(unlock, 450);
        activate(entry);
        scroller.scrollTo({top, behavior: reduced.matches ? 'auto' : 'smooth'});
        schedule();
    }));
    scroller.tabIndex = 0;
    scroller.addEventListener('scroll', schedule, {passive:true});
    for (const event of ['wheel','touchstart','keydown','pointerdown']) scroller.addEventListener(event, unlock, {passive:true});
    scroller.addEventListener('scrollend', unlock);
    library.addEventListener('toggle', unlock);
    library.addEventListener('transitionend', schedule);
    window.addEventListener('resize', schedule, {passive:true});
    function revealCurrent() {
        if (initialReveal || !desktop.matches || !library.open) return;
        const slug = new URLSearchParams(location.search).get('class');
        const active = Array.from(library.querySelectorAll('a[data-category]')).find(a => a.dataset.category === slug || a.classList.contains('active'));
        if (!active) return;
        initialReveal = true;
        active.classList.add('active');
        active.setAttribute('aria-current','page');
        const top = position(active), bottom = top + active.offsetHeight;
        if (top < scroller.scrollTop + 16) scroller.scrollTop = Math.max(0,top - 16);
        else if (bottom > scroller.scrollTop + scroller.clientHeight - 28) scroller.scrollTop = bottom - scroller.clientHeight + 28;
    }
    window.addEventListener('ullms-menu-ready', () => { revealCurrent(); schedule(); });
    if (typeof ResizeObserver === 'function') {
        const observer = new ResizeObserver(schedule);
        [scroller, library, shell.querySelector('.sidebar-account-zone')].filter(Boolean).forEach(el => observer.observe(el));
    }
    if (typeof MutationObserver === 'function') new MutationObserver(() => { revealCurrent(); schedule(); }).observe(scroller, {childList:true,subtree:true});
    revealCurrent();
    schedule();
})();
