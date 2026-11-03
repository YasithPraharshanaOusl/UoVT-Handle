(function () {
    const root = document.documentElement;
    const version = root.dataset.appVersion || 'dev';
    const versionKey = 'uovt-app-version';
    const cachePrefix = 'uovt-cache-';
    const previous = sessionStorage.getItem(versionKey);
    if (previous && previous !== version) {
        Object.keys(sessionStorage)
            .filter(key => key.startsWith('uovt-') && key !== versionKey)
            .forEach(key => sessionStorage.removeItem(key));
        if ('caches' in window) caches.keys().then(keys => Promise.all(keys.map(key => caches.delete(key)))).catch(() => {});
        if (navigator.serviceWorker?.controller) navigator.serviceWorker.controller.postMessage({ type: 'clear-caches' });
    }
    sessionStorage.setItem(versionKey, version);

    function clearClientState() {
        Object.keys(sessionStorage).filter(key => key.startsWith('uovt-')).forEach(key => sessionStorage.removeItem(key));
        Object.keys(localStorage).filter(key => key.startsWith('uovt-cache-')).forEach(key => localStorage.removeItem(key));
        localStorage.setItem('uovt-logout', String(Date.now()));
        if ('caches' in window) caches.keys().then(keys => Promise.all(keys.map(key => caches.delete(key)))).catch(() => {});
    }
    window.addEventListener('storage', event => {
        if (event.key === 'uovt-logout') {
            Object.keys(sessionStorage).filter(key => key.startsWith('uovt-')).forEach(key => sessionStorage.removeItem(key));
            window.location.assign('/account/login');
        }
    });
    document.addEventListener('submit', event => {
        const form = event.target.closest('form[action$="/logout"]');
        if (form) clearClientState();
    });
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js?v=' + encodeURIComponent(version), { updateViaCache: 'none' }).catch(error => {
            console.warn('Offline shell unavailable:', error.message);
        });
    }
})();
