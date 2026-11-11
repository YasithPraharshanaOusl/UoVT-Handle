// DEV-12: the developer session lasts 2 hours. Five minutes before the end a banner counts down, so nobody is signed out in the
// middle of a query. The end time comes from the "devSessionEnds" cookie (set at sign-in, not a secret). "Sign in again" opens
// the sign-in page in a new tab; when that sign-in succeeds the cookie holds a later time and the banner goes away by itself.
(function () {
    const WARN_MS = 5 * 60 * 1000;
    const endTime = () => {
        const match = /(?:^|;\s*)devSessionEnds=(\d+)/.exec(document.cookie || '');
        return match ? Number(match[1]) : 0;
    };
    let banner = null;
    let text = null;
    const ensure = () => {
        if (banner) return;
        banner = document.createElement('div');
        banner.className = 'dev-session-banner';
        banner.setAttribute('role', 'alert');
        text = document.createElement('span');
        const link = document.createElement('a');
        link.href = '/team/develop/login';
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = 'Sign in again';
        banner.append(text, link);
        document.body.prepend(banner);
    };
    const clear = () => { if (banner) { banner.remove(); banner = null; text = null; } };
    const clock = ms => Math.floor(ms / 60000) + ':' + String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
    function tick() {
        const end = endTime();
        const left = end - Date.now();
        if (!end || left > WARN_MS) { clear(); return; }
        ensure();
        text.textContent = left > 0 ? 'Your developer session ends in ' + clock(left) + '. Save your work, then ' : 'Your developer session has ended. ';
    }
    tick();
    window.setInterval(tick, 1000);
})();
