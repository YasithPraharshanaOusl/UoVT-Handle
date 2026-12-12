// "5 min ago" style times for the server-rendered pages (the admin and the support workspaces both use it).
export const ago = value => {
    const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
    if (Number.isNaN(seconds)) return '';
    if (seconds < 60) return 'just now';
    if (seconds < 3600) return Math.floor(seconds / 60) + ' min';
    if (seconds < 86400) return Math.floor(seconds / 3600) + ' h';
    return Math.floor(seconds / 86400) + ' d';
};
// "5 min ago" (and plain "just now", never "just now ago"); '' when the value is not a date.
export const agoText = value => { const text = ago(value); return text === 'just now' || text === '' ? text : text + ' ago'; };
