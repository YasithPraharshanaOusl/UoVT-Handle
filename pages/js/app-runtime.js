(function () {
    const root = document.documentElement;
    const version = root.dataset.appVersion || 'dev';
    const versionKey = 'ullms-app-version';
    const readSession = key => {
        try { return sessionStorage.getItem(key); } catch { return null; }
    };
    const removeOwnedState = () => {
        try {
            Object.keys(sessionStorage)
                .filter(key => key.startsWith('ullms-'))
                .forEach(key => sessionStorage.removeItem(key));
        } catch (error) {
            console.warn('Session cache cleanup failed:', error.message);
        }
        try {
            Object.keys(localStorage)
                .filter(key => key.startsWith('ullms-cache-'))
                .forEach(key => localStorage.removeItem(key));
        } catch (error) {
            console.warn('Persistent cache cleanup failed:', error.message);
        }
    };
    const clearBrowserCaches = (preserveSeasonalAudio = false) => {
        if ('caches' in window) {
            caches.keys().then(keys => Promise.all(keys.filter(key => !preserveSeasonalAudio || !key.startsWith('ullms-seasonal-audio-')).map(key => caches.delete(key)))).catch(() => {});
        }
        if (navigator.serviceWorker?.controller) {
            navigator.serviceWorker.controller.postMessage({ type: 'clear-caches', preserveSeasonalAudio });
        }
    };
    const previous = readSession(versionKey);
    if (previous && previous !== version) {
        removeOwnedState();
        clearBrowserCaches(true);
    }
    try { sessionStorage.setItem(versionKey, version); } catch {}

    function clearClientState() {
        removeOwnedState();
        clearBrowserCaches();
        try { localStorage.setItem('ullms-logout', String(Date.now())); } catch {}
    }
    window.addEventListener('storage', event => {
        if (event.key === 'ullms-logout') {
            removeOwnedState();
            clearBrowserCaches();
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
