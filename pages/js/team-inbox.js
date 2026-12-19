// Inbox: requests only the small JSON fragment, so filters/search and scroll state stay in place.
// Every 20 s while visible, 60 s when the tab is hidden. Optional browser and sound alerts are opt-in.
(() => {
    const list = document.getElementById('inboxList');
    if (!list) return;
    const baseTitle = document.title.replace(/^\(\d+\)\s*/, '');
    const alertButton = document.getElementById('teamAlertEnable');
    const alertStatus = document.getElementById('teamAlertStatus');
    const ALERT_KEY = 'ullms-support-inbox-alerts-v1';
    let alertsEnabled = false;
    let busy = false;
    let audioContext = null;

    try { alertsEnabled = localStorage.getItem(ALERT_KEY) === 'on'; } catch { /* private browsing can disable storage */ }
    function showCount() {
        const n = Number(list.dataset.count) || 0;
        document.title = (n ? `(${n}) ` : '') + baseTitle;
    }
    function setAlertStatus(text) { if (alertStatus) alertStatus.textContent = text; }
    function beep() {
        if (!alertsEnabled) return;
        try {
            const Audio = window.AudioContext || window.webkitAudioContext;
            if (!Audio) return;
            audioContext ||= new Audio();
            if (audioContext.state === 'suspended') audioContext.resume();
            const oscillator = audioContext.createOscillator();
            const gain = audioContext.createGain();
            oscillator.type = 'sine';
            oscillator.frequency.value = 740;
            gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.075, audioContext.currentTime + 0.025);
            gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.32);
            oscillator.connect(gain); gain.connect(audioContext.destination);
            oscillator.start(); oscillator.stop(audioContext.currentTime + 0.34);
        } catch { /* sound is optional */ }
    }
    function notifyNewWork(count) {
        if (!alertsEnabled) return;
        beep();
        if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
            try { new Notification('ULLMS support inbox', { body: count === 1 ? 'A new conversation is waiting for the support team.' : `${count} new conversations are waiting for the support team.`, tag: 'ullms-support-inbox' }); } catch { /* notifications can be blocked by the browser */ }
        }
    }
    if (alertButton) {
        alertButton.hidden = !('Notification' in window) && !('AudioContext' in window || 'webkitAudioContext' in window);
        alertButton.textContent = alertsEnabled ? 'Disable browser and sound alerts' : 'Enable browser and sound alerts';
        setAlertStatus(alertsEnabled ? 'Alerts are enabled in this browser.' : 'Alerts are off in this browser.');
        alertButton.addEventListener('click', async () => {
            if (alertsEnabled) {
                alertsEnabled = false;
                try { localStorage.removeItem(ALERT_KEY); } catch {}
                alertButton.textContent = 'Enable browser and sound alerts';
                setAlertStatus('Alerts are off in this browser.');
                return;
            }
            if ('Notification' in window && Notification.permission === 'default') {
                try { await Notification.requestPermission(); } catch { /* sound can still be enabled */ }
            }
            alertsEnabled = true;
            try { localStorage.setItem(ALERT_KEY, 'on'); } catch {}
            try {
                const Audio = window.AudioContext || window.webkitAudioContext;
                if (Audio) { audioContext ||= new Audio(); if (audioContext.state === 'suspended') await audioContext.resume(); }
            } catch {}
            alertButton.textContent = 'Disable browser and sound alerts';
            setAlertStatus('Alerts enabled. Browser pop-ups depend on your browser permission.');
            beep();
        });
    }

    async function refresh() {
        if (busy) return;
        busy = true;
        try {
            const response = await fetch(location.pathname + location.search, {
                credentials: 'same-origin',
                headers: { Accept: 'application/json' }
            });
            if (response.redirected && response.url.includes('/login')) { location.href = response.url; return; }
            if (!response.ok) return;
            const data = await response.json();
            if (!data.ok || typeof data.html !== 'string') return;
            const before = Number(list.dataset.count) || 0;
            const priorRows = new Map([...list.querySelectorAll('tr[data-conversation-id]')].map(row => [
                row.dataset.conversationId,
                { at: Date.parse(row.dataset.lastMessageAt || '') || 0, status: row.dataset.status }
            ]));
            const parsed = document.createElement('template');
            parsed.innerHTML = data.html;
            const incomingRows = [...parsed.content.querySelectorAll('tr[data-conversation-id]')];
            const newlyWaiting = incomingRows.filter(row => {
                if (row.dataset.status !== 'waiting_staff') return false;
                const old = priorRows.get(row.dataset.conversationId);
                return !old || (Date.parse(row.dataset.lastMessageAt || '') || 0) > old.at;
            }).length;
            list.innerHTML = data.html;
            list.dataset.count = String(Number(data.count) || 0);
            list.dataset.visibleCount = String(Number(data.visibleCount) || 0);
            list.dataset.total = String(Number(data.total) || 0);
            const overview = document.querySelector('.team-inbox-overview');
            if (overview) {
                const number = overview.querySelector('strong');
                const label = overview.querySelector('small');
                const total = Number(data.total) || 0;
                const noun = total === 1 ? 'conversation' : 'conversations';
                if (number) number.textContent = String(total);
                if (label) label.textContent = `${noun} found`;
                overview.setAttribute('aria-label', `${total} ${noun} found`);
            }
            if (window.teamRefreshTimes) window.teamRefreshTimes(list);
            showCount();
            const after = Number(list.dataset.count) || 0;
            if (after > before || newlyWaiting > 0) {
                list.classList.add('flash-new');
                setTimeout(() => list.classList.remove('flash-new'), 1500);
                notifyNewWork(Math.max(1, after - before, newlyWaiting));
            }
        } catch { /* try again next time */ } finally { busy = false; }
    }
    function schedule() {
        setTimeout(async () => {
            await refresh();
            schedule();
        }, document.hidden ? 60000 : 20000);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    showCount();
    schedule();
})();
