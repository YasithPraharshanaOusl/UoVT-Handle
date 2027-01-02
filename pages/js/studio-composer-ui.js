const $ = (s) => document.querySelector(s),
    esc = (s) =>
        String(s ?? '').replace(
            /[&<>"']/g,
            (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]
        );
const icons = {
    overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    library: 'M4 4v16M8 4v16M12 7v13M15 4l5 16',
    plus: 'M5 12h14M12 5v14',
    import: 'M12 16V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5',
    image: 'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2zM3 17l6-6 8 10m-4-5 4-4 4 4M15 7a1 1 0 1 1-.01 0',
    reports: 'M5 21V4q3-2 7 0t8 0v10q-4 2-8 0t-7 0',
    analytics: 'M4 20V10m5 10V4m5 16v-7m5 7V7',
    org: 'M9 3h6v5H9zM2 16h6v5H2zM16 16h6v5h-6zM12 8v4M5 16v-4h14v4',
    tags: 'M3 4h9l9 9-8 8-10-10zM8 8h.1',
    cap: 'M2 9l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 9v7',
    panel: 'M3 4h18v16H3zM9 4v16',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
    bell: 'M5 10a7 7 0 0 1 14 0q0 5 2 7H3q2-2 2-7m5 10q2 2 4 0',
    sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
    moon: 'M20 15A9 9 0 1 1 9 4a8 8 0 0 0 11 11z',
    calendar: 'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18',
    right: 'M9 5l7 7-7 7',
    left: 'M15 5l-7 7 7 7',
    down: 'M5 9l7 7 7-7',
    link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 6a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
    check: 'M4 12l5 5L20 6',
    x: 'M6 6l12 12M6 18 18 6',
    help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 0-1 2m0 3h.01',
    edit: 'M4 16 17 3l4 4-13 13-5 1zM14 6l4 4',
    eye: 'M2 12q10-16 20 0-10 16-20 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    file: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4',
    building: 'M2 9l10-6 10 6zM5 12v6m5-6v6m4-6v6m5-6v6M3 21h18',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
    refresh: 'M20 10A8 8 0 0 0 5 7l-2 3m0-6v6h6m-5 4a8 8 0 0 0 15 3l2-3m0 6v-6h-6',
    menu: 'M3 6h18M3 12h18M3 18h18'
};
const I = (id, n = 18) =>
    id === 'play'
        ? '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path fill="currentColor" d="M4 2v14l12-7z"/></svg>'
        : `<svg aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[id]}"/></svg>`;
const logo = `<svg aria-hidden="true" width="35" height="37" viewBox="0 0 36 38" fill="currentColor"><path d="M1 7l14 7v21L1 28zM19 14l16-8v7l-16 8z"/><path opacity=".65" d="M19 24l16-8v7l-16 8zM5 5L15 0l14 6-12 6z"/></svg>`;
Object.assign(icons, {
    save: 'M4 3h12l5 5v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM8 3v6h8V3M7 21v-8h10v8',
    focus: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
    eyeOff: 'M3 3l18 18M10 5.6Q17 4 22 12l-3 4M6 7l-4 5q6 9 14 6M10 10a3 3 0 0 0 4 4',
    tick: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M8 12l3 3 5-6',
    tune: 'M4 8h6m4 0h6M4 16h11m4 0h1M14 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0M19 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
    details: 'M20 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5M17 3a2 2 0 0 1 3 3L11 15l-4 1 1-4z',
    board: 'M5 5h4M15 5h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1M9 3h6v4H9zM8 14l3 3 5-6'
});
const ytMark =
    '<svg width="20" height="16" viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" rx="5" fill="#ff3838"/><path d="M11 5.5l8 4.5-8 4.5Z" fill="white"/></svg>';

export { $, esc, I, ytMark };
export const config = JSON.parse($('#composerData').textContent);
export const root = '/team/resource-studio';
export const dialog = $('#composerDialog');
export const btn = (ic, name, action, cl = '', compact = false) =>
    `<button type="button" data-do="${esc(action)}" class="${cl} ${compact ? 'icon' : ''}" title="${esc(name)}" aria-label="${esc(name)}">${ic ? I(ic) : ''}${compact ? '' : esc(name)}</button>`;
export const ib = (ic, name, action, cl) => btn(ic, name, action, cl, true);
export const field = (name, content) => `<label><span>${esc(name)}</span>${content}</label>`;
export const input = (id, placeholder, value = '', max = 160, type = 'text') =>
    `<input type="${type}" id="${id}" maxlength="${max}" placeholder="${esc(placeholder)}" value="${esc(value)}" autocomplete="off">`;
export function select(id, pairs, value, label) {
    return `<span class="select"><select id="${id}" aria-label="${esc(label)}">${pairs.map(([v, t]) => `<option value="${esc(v)}" ${String(value) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>${I('down', 14)}</span>`;
}
let timer;
export function toast(message) {
    clearTimeout(timer);
    $('#toast').textContent = message;
    $('#toast').classList.add('on');
    timer = setTimeout(() => $('#toast').classList.remove('on'), 3400);
}
export function modal(title, body, foot = '', center = false) {
    dialog.className = center ? 'center' : '';
    dialog.innerHTML = `<article><div class="dhead"><h2 id="dialogTitle">${esc(title)}</h2>${ib('x', 'Close', 'close')}</div>
        <div class="dbody stack">${body}<small id="problem" role="alert"></small></div>${foot ? `<div class="dfoot">${foot}</div>` : ''}</article>`;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('button').focus({ preventScroll: true });
    $('.dbody').scrollTop = 0;
}
const nav = [
    ['', 'Overview', 'overview'],
    ['library', 'Library', 'library'],
    ['create', 'Add resource', 'plus'],
    ['import', 'Bulk import', 'import'],
    ['covers', 'Covers', 'image'],
    ['reports', 'Reports', 'reports'],
    ['analytics', 'Analytics', 'analytics'],
    ['organisation', 'Organisation', 'org'],
    ['categories', 'Document categories', 'tags'],
    ['access', 'Academic access', 'cap']
];
let notices;
const storage = 'ullms-studio-rail';
function mobile(on) {
    document.body.classList.toggle('open', on);
    $('#shade').hidden = !on;
    $('#work').inert = on;
    $('#sidebar').inert = !on && matchMedia('(max-width:980px)').matches;
    $(on ? '[data-do="closeMenu"]' : '[data-do="menu"]').focus();
}
function shell() {
    const mini = document.body.classList.contains('mini');
    const initials = config.by
        .trim()
        .split(/\s+/)
        .map((s) => s[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();
    $('#sidebar').innerHTML =
        `<div class="brand">${logo}<div><b>ULLMS</b><span>Resource Studio</span></div>${ib('x', 'Close menu', 'closeMenu', 'mobile')}</div>
    <nav aria-label="Resource Studio pages">${nav.map(([key, label, symbol], i) => `${[1, 5, 7].includes(i) ? `<small>${{ 1: 'Resources', 5: 'Insights', 7: 'Academic' }[i]}</small>` : ''}<a title="${label}" href="${root}${key ? '/' + key : ''}" ${key === 'create' ? 'aria-current="page"' : ''}>${I(symbol, 19)}<span>${label}</span>${key === 'reports' ? '<b id="reportCount" hidden></b>' : ''}</a>`).join('')}</nav>
    <div class="foot">${btn('help', 'Studio guide', 'guide', 'ghost')}${btn('panel', mini ? 'Expand sidebar' : 'Collapse sidebar', 'collapse', 'ghost desktop')}</div>`;
    $('#topbar').innerHTML =
        `${ib('menu', 'Open menu', 'menu', 'mobile')}<div class="crumb">Resource Studio ${I('right', 14)} <strong>Add resource</strong></div><div class="grow"></div>
    <button type="button" class="quick" data-do="search">${I('search')}Search studio<kbd>Ctrl K</kbd></button>${ib('search', 'Search studio', 'search', 'mobile')}
    ${ib(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon', 'Switch theme', 'theme')}
    ${ib('bell', 'Notifications', 'notifications')}
    <button class="avatar" data-do="account" aria-label="Account menu">${esc(initials)}</button>`;
    showCounts();
}
function showCounts() {
    if (!notices) return;
    const reports = notices.tasks?.find((t) => /link-reports|studio\/reports/.test(t.href));
    if (reports?.count) {
        $('#reportCount').textContent = String(reports.count);
        $('#reportCount').hidden = false;
    }
    $('[data-do="notifications"]').classList.toggle('dot', Number(notices.total) > 0);
}
async function loadNotifications() {
    try {
        const res = await fetch('/team/admin/api/notifications', {
            cache: 'no-store',
            headers: { Accept: 'application/json' }
        });
        if (res.ok) {
            notices = await res.json();
            showCounts();
        }
    } catch {
        /* The editor stays available when the notification service is offline. */
    }
}
function notifications() {
    const tasks = (notices?.tasks || [])
        .filter((t) => /^\/team\//.test(t.href))
        .map((t) => `<a href="${esc(t.href)}">${esc(t.label)} · ${Number(t.count)}</a>`)
        .join('');
    const items = (notices?.items || [])
        .map((item) => `<div><strong>${esc(item.title)}</strong><p>${esc(item.message)}</p></div>`)
        .join('');
    modal(
        'Notifications',
        tasks + items || `<p>${notices ? 'You are all caught up.' : 'Notifications are unavailable.'}</p>`,
        '<a href="/team/admin/announcements">Announcements</a>'
    );
}
function guide() {
    modal(
        'Studio guide',
        `<div><h3>1. Resource details</h3><p>Paste an HTTPS link, give it a title and choose a category. Use the image icon on the student card to choose a cover.</p></div>
    <div><h3>2. Academic access</h3><p>Search across universities and select the groups that should see the resource. Edit each row to set its study period and any teaching details.</p></div>
    <div><h3>3. Check and add</h3><p>Use Preview as to compare placements. Hidden resources stay out of student libraries. Save draft keeps a copy in this tab. Review &amp; add lets you confirm the details before saving.</p></div>`,
        `<a href="${root}/create?classic=1">Standard form</a>${btn('', 'Done', 'close', 'primary')}`
    );
}
function account() {
    modal(
        'Account',
        `<strong>${esc(config.by)}</strong><a href="/team/admin/account">My sign-in</a><a href="/team/admin/dashboard">Back to Admin</a><a target="_blank" rel="noopener" href="/">View site</a>
    <form action="/team/admin/logout" method="POST"><button type="submit">Log out</button></form>`,
        '',
        true
    );
}
function search() {
    modal(
        'Search studio',
        `<input type="search" id="query" aria-label="Find a page or resource" placeholder="Find a page or resource…"><nav class="finder"></nav>`,
        '',
        true
    );
    const refresh = () => {
        const q = $('#query').value.trim();
        $('.finder').innerHTML =
            nav
                .filter(([, n]) => n.toLowerCase().includes(q.toLowerCase()))
                .map(([k, n, i]) => `<a href="${root}${k ? '/' + k : ''}">${I(i)}${n}</a>`)
                .join('') +
            (q
                ? `<a href="${root}/library?resourceSearch=${encodeURIComponent(q)}">${I('search')}Search the Library</a>`
                : '');
    };
    $('#query').oninput = refresh;
    $('#query').onkeydown = (e) => {
        if (e.key === 'Enter') $('.finder a')?.click();
    };
    $('#query').focus();
    refresh();
}
export function initialize(actions, busy) {
    try {
        document.body.classList.toggle('mini', sessionStorage.getItem(storage) === '1');
    } catch {}
    shell();
    loadNotifications();
    Object.assign(actions, {
        account,
        guide,
        notifications,
        menu: () => mobile(true),
        closeMenu: () => mobile(false),
        close: () => dialog.close(),
        search,
        collapse: () => {
            const mini = document.body.classList.toggle('mini');
            try {
                sessionStorage.setItem(storage, mini ? '1' : '0');
            } catch {}
            shell();
        },
        theme: () => {
            const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
            window.ullmsTheme?.applyTheme(next);
            document.documentElement.dataset.theme = next;
            try {
                localStorage.setItem('ullms-theme', next);
            } catch {}
            shell();
        }
    });
    $('#shade').onclick = actions.closeMenu;
    dialog.oncancel = (e) => {
        if (busy()) e.preventDefault();
    };
    document.addEventListener('click', (event) => {
        if (busy()) return;
        if (event.target === dialog) return dialog.close();
        const hit = event.target.closest('[data-do]');
        if (hit) {
            const [name, arg] = hit.dataset.do.split('|');
            if (name === 'guide' && document.body.classList.contains('open')) mobile(false);
            actions[name]?.(arg);
        }
    });
    document.addEventListener(
        'keydown',
        (e) => {
            if (e.key === 'Escape' && !dialog.open && document.body.classList.contains('open')) mobile(false);
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !dialog.open) {
                if (document.body.classList.contains('open')) mobile(false);
                e.preventDefault();
                e.stopImmediatePropagation();
                search();
            }
        },
        true
    );
    matchMedia('(min-width:981px)').addEventListener('change', (e) => {
        if (e.matches) mobile(false);
        else $('#sidebar').inert = !document.body.classList.contains('open');
    });
    $('#sidebar').inert = matchMedia('(max-width:980px)').matches;
}
