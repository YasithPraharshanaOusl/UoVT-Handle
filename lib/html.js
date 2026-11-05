// Small HTML/cookie helpers shared by every page. Import them instead of copying them into a page:
//   import { escapeHtml } from '../lib/html.js';   (use '../../../lib/html.js' from pages/team/admin or pages/team/develop)

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

// Always wrap user-controlled text in escapeHtml() before putting it inside an HTML template string.
export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ESCAPES[character]);
}

// Reads one cookie value from a request (or undefined).
export function getCookie(req, name) {
    for (const part of (req.headers?.cookie || '').split(';')) {
        const index = part.indexOf('=');
        if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
    }
    return undefined;
}
