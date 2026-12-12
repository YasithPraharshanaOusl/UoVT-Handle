// Pages of one area share a row of tabs under the page title (not the side menu): Students, Organisation.
// `sectionTabs(areaId, currentId)` draws the row; `pageHeader` draws the title, a short line and the main action.
import { escapeHtml } from './html.js';
import { icon } from './admin-ui.js';

export const AREAS = {
    students: {
        label: 'Students',
        tabs: [
            { id: 'students', href: '/team/admin/users', label: 'All students' },
            { id: 'student-import', href: '/team/admin/student-import', label: 'Import CSV' },
            { id: 'student-settings', href: '/team/admin/student-settings', label: 'Student settings' }
        ]
    },
    resources: {
        label: 'Add resources',
        tabs: [
            { id: 'single', href: '/team/admin/submit', label: 'Add one link' },
            { id: 'import', href: '/team/admin/import', label: 'Import a file' }
        ]
    },
    links: {
        label: 'Resource links',
        tabs: [
            { id: 'links', href: '/team/admin/links', label: 'All links' },
            { id: 'link-reports', href: '/team/admin/link-reports', label: 'Reports', badge: 'reports' }
        ]
    },
    organization: {
        label: 'Organisation',
        tabs: [
            { id: 'overview', href: '/team/admin/organization', label: 'Overview' },
            { id: 'universities', href: '/team/admin/universities', label: 'Universities' },
            { id: 'faculties', href: '/team/admin/faculties', label: 'Faculties' },
            { id: 'departments', href: '/team/admin/departments', label: 'Departments' },
            { id: 'degrees', href: '/team/admin/degrees', label: 'Degrees' },
            { id: 'requests', href: '/team/admin/campus-requests', label: 'Campus requests', badge: 'requests' }
        ]
    }
};

/** The tab row of one area. `badges` is { requests: 3 } for the small count on a tab. */
export function sectionTabs(areaId, currentId, badges = {}, { noLoading = false } = {}) {
    const area = Object.hasOwn(AREAS, areaId) ? AREAS[areaId] : null;
    if (!area) return '';
    const loadingAttr = noLoading ? ' data-no-loading' : '';
    return `<nav class="am-tabs" aria-label="${escapeHtml(area.label)} pages">${area.tabs.map(tab => {
        const count = tab.badge && Number(badges[tab.badge]) > 0 ? `<b class="am-tab-count">${Number(badges[tab.badge]) > 99 ? '99+' : Number(badges[tab.badge])}</b>` : '';
        return `<a class="am-tab"${loadingAttr} href="${tab.href}"${tab.id === currentId ? ' aria-current="page"' : ''}>${escapeHtml(tab.label)}${count}</a>`;
    }).join('')}</nav>`;
}

/** Page title, one calm sentence and the main action(s). `actions` is trusted HTML built by the page. */
export function pageHeader({ title, intro = '', actions = '', eyebrow = '' }) {
    return `<header class="am-page-head">
        <div>${eyebrow ? `<p class="am-eyebrow">${escapeHtml(eyebrow)}</p>` : ''}<h1>${escapeHtml(title)}</h1>${intro ? `<p class="am-intro">${escapeHtml(intro)}</p>` : ''}</div>
        ${actions ? `<div class="am-page-actions">${actions}</div>` : ''}
    </header>`;
}

/** A flash line after a form: the same two kinds everywhere. */
export function flash(message, type = 'success') {
    if (!message) return '';
    return `<div class="admin-alert ${type === 'error' ? 'error' : 'success'}" role="${type === 'error' ? 'alert' : 'status'}">${escapeHtml(message)}</div>`;
}

/** A button that opens the side panel `id` (see pages/js/admin-shell.js). `fill` is an object copied into the panel's fields. */
export function drawerButton({ id, label, cls = 'admin-secondary-button', fill = null, iconName = '', title = '' }) {
    const data = fill ? ` data-fill="${escapeHtml(JSON.stringify(fill))}"` : '';
    return `<button type="button" class="${cls}" data-drawer-open="${escapeHtml(id)}"${data}${title ? ` title="${escapeHtml(title)}"` : ''}>${iconName ? icon(iconName, 16) : ''}<span>${escapeHtml(label)}</span></button>`;
}

/** The empty shell of a side panel; `body` and `footer` are trusted HTML. */
export function drawer({ id, title, subtitle = '', body, footer = '', wide = false }) {
    return `<div class="am-drawer-backdrop" data-drawer-backdrop="${escapeHtml(id)}" hidden></div>
    <div class="am-drawer${wide ? ' is-wide' : ''}" id="${escapeHtml(id)}" role="dialog" aria-modal="true" aria-labelledby="${escapeHtml(id)}-title" hidden>
        <header class="am-drawer-head">
            <div><h2 id="${escapeHtml(id)}-title" data-fill-text="_title">${escapeHtml(title)}</h2>${subtitle ? `<p data-fill-text="_subtitle">${escapeHtml(subtitle)}</p>` : ''}</div>
            <button type="button" class="am-icon-button" data-drawer-close aria-label="Close panel">${icon('close', 18)}</button>
        </header>
        <div class="am-drawer-body">${body}</div>
        ${footer ? `<footer class="am-drawer-foot">${footer}</footer>` : ''}
    </div>`;
}
