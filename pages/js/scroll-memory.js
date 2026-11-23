// LOAD-17: Back and Forward return to where the person was on a student page, also when the page draws its content
// from the API after it has loaded (the browser restores the scroll position before that content exists, so it lands at the top).
// The position is kept in sessionStorage under "ullms-scroll-v1:<address>", so signing out removes it with the other "ullms-" keys.
// A page that draws late calls window.ullmsScroll.restore() after each drawing; it scrolls only when this visit was Back/Forward
// and stops once the page is tall enough to reach the saved position.
(function () {
    const KEY = 'ullms-scroll-v1:' + window.location.pathname + window.location.search;
    let done = false;
    const wasBackOrForward = () => {
        try {
            const entry = performance.getEntriesByType('navigation')[0];
            return Boolean(entry) && entry.type === 'back_forward';
        } catch (error) { return false; }
    };
    const savedPosition = () => {
        try { return Number(sessionStorage.getItem(KEY)); } catch (error) { return 0; }
    };
    const save = () => {
        try { sessionStorage.setItem(KEY, String(Math.max(0, Math.round(window.scrollY)))); } catch (error) { /* storage blocked: Back still works the browser's way */ }
    };
    function restore() {
        if (done) return;
        if (!wasBackOrForward()) { done = true; return; }
        const wanted = savedPosition();
        if (!(wanted > 0)) { done = true; return; }
        const reachable = document.documentElement.scrollHeight - window.innerHeight;
        window.scrollTo(0, Math.min(wanted, Math.max(0, reachable)));
        if (reachable >= wanted - 1) done = true;
    }
    window.ullmsScroll = { restore };
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
    window.addEventListener('load', restore);
})();
