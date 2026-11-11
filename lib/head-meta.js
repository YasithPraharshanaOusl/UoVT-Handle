// One place for the extra <head> tags of every page: description, theme-color, and (public pages only) canonical + Open Graph + Twitter.
// Tags a page already wrote itself are never added twice. Everything printed is escaped.
import { escapeHtml } from './html.js';
import { getUiConfig } from './ui-config.js';

const DEFAULT_BASE_URL = 'https://uovt.ypcs.com.lk';

// Public pages: short, honest descriptions (about 150 characters at most).
export const PUBLIC_PAGES = {
    '/': 'Lecture videos, past papers and important links for every UoVT department, in one place. Built by a UoVT student, for UoVT students.',
    '/about': 'Why the UoVT Student Learning Space exists, who built it, and how it grew from one student recording lectures for his friends.',
    '/services': 'Browse lecture videos, past papers and links shared for your UoVT department and semester.',
    '/contact': 'Contact the UoVT Student Learning Space team for help with your account, resources or support.',
    '/privacy': 'How the UoVT Student Learning Space handles your information.',
    '/terms': 'The rules for using the UoVT Student Learning Space.'
};

const DESCRIPTIONS = {
    team: 'Private workspace for the UoVT Student Learning Space team.',
    account: 'Your private UoVT Student Learning Space account.',
    other: 'UoVT Student Learning Space: lecture videos, past papers and links for UoVT students.'
};

// Browser bar colours: [light, dark]. Same neutrals as the page backgrounds so the bar does not flash a different colour.
const THEME_COLORS = {
    public: ['#f8fafc', '#0f1420'],
    admin: ['#f4f6fb', '#0c1322'],
    developer: ['#f6f5fb', '#0b0f14'],
    support: ['#f2f8f5', '#09130f'],
    representative: ['#fff8f1', '#2d1a0a']
};

export function spaceOfPath(pathname) {
    const p = String(pathname || '/');
    if (/^\/team\/admin(\/|$)/.test(p)) return 'admin';
    if (/^\/team\/develop(\/|$)/.test(p)) return 'developer';
    if (/^\/team\/support(\/|$)/.test(p)) return 'support';
    if (/^\/team\/representative(\/|$)/.test(p)) return 'representative';
    return 'public';
}

export function baseUrl(env = process.env) {
    return String(env.PUBLIC_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

function descriptionFor(pathname) {
    if (Object.prototype.hasOwnProperty.call(PUBLIC_PAGES, pathname)) return PUBLIC_PAGES[pathname];
    if (/^\/team(\/|$)/.test(pathname)) return DESCRIPTIONS.team;
    if (/^\/account(\/|$)/.test(pathname)) return DESCRIPTIONS.account;
    return DESCRIPTIONS.other;
}

// head = the page's own <head> HTML (used only to see which tags already exist).
export function buildHeadMeta({ pathname = '/', title = '', head = '', env = process.env } = {}) {
    const path = String(pathname || '/').split('?')[0].replace(/\/+$/, '') || '/';
    const has = pattern => pattern.test(head);
    const out = [];
    const space = spaceOfPath(path);
    const description = descriptionFor(path);

    if (!has(/<meta\b[^>]*\bname=["']description["']/i)) {
        out.push(`<meta name="description" content="${escapeHtml(description)}">`);
    }
    if (!has(/<meta\b[^>]*\bname=["']theme-color["']/i)) {
        const [light, dark] = THEME_COLORS[space];
        out.push(`<meta name="theme-color" content="${light}" media="(prefers-color-scheme: light)">`);
        out.push(`<meta name="theme-color" content="${dark}" media="(prefers-color-scheme: dark)">`);
    }
    // Canonical and social preview only where a search engine or a chat app may read the page.
    if (Object.prototype.hasOwnProperty.call(PUBLIC_PAGES, path)) {
        const url = baseUrl(env) + (path === '/' ? '/' : path);
        const brand = getUiConfig(env).brand;
        const cleanTitle = String(title || brand);
        if (!has(/<link\b[^>]*\brel=["']canonical["']/i)) out.push(`<link rel="canonical" href="${escapeHtml(url)}">`);
        if (!has(/<meta\b[^>]*\bproperty=["']og:title["']/i)) {
            out.push(
                `<meta property="og:type" content="website">`,
                `<meta property="og:site_name" content="${escapeHtml(brand)}">`,
                `<meta property="og:title" content="${escapeHtml(cleanTitle)}">`,
                `<meta property="og:description" content="${escapeHtml(description)}">`,
                `<meta property="og:url" content="${escapeHtml(url)}">`,
                `<meta property="og:image" content="${escapeHtml(baseUrl(env) + '/fevicon.png')}">`
            );
        }
        if (!has(/<meta\b[^>]*\bname=["']twitter:card["']/i)) {
            out.push(
                `<meta name="twitter:card" content="summary">`,
                `<meta name="twitter:title" content="${escapeHtml(cleanTitle)}">`,
                `<meta name="twitter:description" content="${escapeHtml(description)}">`
            );
        }
    }
    return out.join('');
}

// Reads the page's own <title> text back (plain text, entities left as written; the helper escapes again only decoded text).
export function readTitle(html) {
    const match = /<title>([\s\S]*?)<\/title>/i.exec(String(html || ''));
    if (!match) return '';
    return match[1]
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
}
