// Pure rules for the admin Support requests list and its exports.
export const SOURCES = Object.freeze(['all', 'student', 'support']);
export const SORTS = Object.freeze(['oldest', 'newest']);
export const LIST_LIMIT = 100;

export const CLOSE_REASONS = Object.freeze({
    duplicate: 'Closed: duplicate of another request.',
    spam: 'Closed: not a real request (spam or test).',
    elsewhere: 'Closed: already answered somewhere else.',
    none: 'Closed: no action is needed.'
});

export const WAIT_WARN_HOURS = 24;
export const WAIT_BAD_HOURS = 72;

const HOUR = 60 * 60 * 1000;
const norm = value => String(value ?? '').toLowerCase();
const byTime = row => new Date(row.created_at).getTime() || 0;

export const sourceOf = row => (row?.kind === 'student_to_support' ? 'student' : 'support');

export function durationText(hours) {
    if (!(hours >= 1)) return '< 1 h';
    if (hours < 48) return `${Math.floor(hours)} h`;
    return `${Math.floor(hours / 24)} days`;
}

export function waiting(createdAt, now = Date.now()) {
    const time = new Date(createdAt).getTime();
    if (Number.isNaN(time)) return { hours: 0, level: 'fresh', label: '' };
    const hours = Math.max(0, (now - time) / HOUR);
    const level = hours >= WAIT_BAD_HOURS ? 'bad' : hours >= WAIT_WARN_HOURS ? 'warn' : 'fresh';
    return { hours, level, label: `Waiting ${durationText(hours)}` };
}

export function summarize(open, answered, now = Date.now()) {
    const waits = open.map(row => waiting(row.created_at, now));
    const oldestOpenHours = waits.reduce((oldest, item) => Math.max(oldest, item.hours), 0);
    return {
        open: open.length,
        answered: answered.length,
        all: open.length + answered.length,
        openFromStudents: open.filter(row => sourceOf(row) === 'student').length,
        openFromSupport: open.filter(row => sourceOf(row) === 'support').length,
        overdue: waits.filter(item => item.level !== 'fresh').length,
        oldestOpenHours,
        capped: open.length >= LIST_LIMIT || answered.length >= LIST_LIMIT
    };
}

export const countLabel = (count, limit = LIST_LIMIT) => (count >= limit ? `${limit}+` : String(count));

export function filterRequests(rows, { source = 'all', category = '', q = '' } = {}) {
    const needle = norm(q).trim();
    return rows.filter(row => {
        if (source !== 'all' && sourceOf(row) !== source) return false;
        if (category && norm(row.category || 'other') !== norm(category)) return false;
        if (!needle) return true;
        const messages = Array.isArray(row.messages) ? row.messages.flatMap(message => [message.sender, message.body]) : [];
        return [
            row.title, row.body, row.student_username, row.contact_email, row.category, row.created_by, row.subject, row.resolution,
            ...messages
        ].some(field => norm(field).includes(needle));
    });
}

export function sortRequests(rows, sort = 'newest') {
    const copy = [...rows];
    copy.sort((a, b) => {
        const dateOrder = sort === 'oldest' ? byTime(a) - byTime(b) : byTime(b) - byTime(a);
        if (dateOrder) return dateOrder;
        const idA = Number(a.id), idB = Number(b.id);
        const idOrder = Number.isFinite(idA) && Number.isFinite(idB) ? idA - idB : String(a.id).localeCompare(String(b.id));
        return sort === 'oldest' ? idOrder : -idOrder;
    });
    return copy;
}

export const defaultSort = status => (status === 'open' ? 'oldest' : 'newest');

export function categoryOptions(rows) {
    return [...new Set(rows.map(row => norm(row.category || 'other')))].sort();
}

export function neighbours(rows, id) {
    const index = rows.findIndex(row => row.id === id);
    if (index === -1) return { prev: null, next: null };
    return { prev: rows[index - 1]?.id ?? null, next: rows[index + 1]?.id ?? null };
}

export const CSV_COLUMNS = Object.freeze([
    'id', 'status', 'source', 'title', 'student', 'category', 'contact_email', 'opened_by', 'opened_at',
    'messages', 'answered_by', 'answered_at', 'answer'
]);

const isoOrEmpty = value => {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString();
};

export function csvRows(rows) {
    return rows.map(row => ({
        id: row.id,
        status: row.status,
        source: sourceOf(row) === 'student' ? 'student' : 'support team',
        title: row.title,
        student: row.student_username || '',
        category: row.category || '',
        contact_email: row.contact_email || '',
        opened_by: row.created_by || '',
        opened_at: isoOrEmpty(row.created_at),
        messages: Array.isArray(row.messages) ? row.messages.length : 0,
        answered_by: row.resolved_by || '',
        answered_at: isoOrEmpty(row.resolved_at),
        answer: row.resolution || ''
    }));
}

export function describeFilters({ status = 'open', source = 'all', category = '', q = '' } = {}) {
    const parts = [status];
    if (source !== 'all') parts.push(source === 'student' ? 'from students' : 'from the support team');
    if (category) parts.push(`category ${category}`);
    if (q) parts.push(`search "${String(q).slice(0, 40)}"`);
    return parts.join(', ');
}
