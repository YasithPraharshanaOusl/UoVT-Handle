// What the representative panel's bell lists: a link was published, a link needs changes, the admin team wrote.
// Pure, so it is tested without a database. The page renders the result; "Mark all read" is saved on the representative's
// request row (portal_representative_requests.updates_read_at), the same idea as a student's announcements_read_at.

export const MAX_UPDATES = 8;

function time(value) {
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * @param {object} input
 * @param {Array} input.submissions  rows with id, title, status, reviewed_at, resent_at
 * @param {Array} input.messages     rows with sender_role, body, created_at (the newest admin one is used)
 * @param {Date|string|null} input.readAt   the time of the last "Mark all read" (null = never)
 * @param {number} input.unreadMessages     admin messages the chat screen has not shown yet
 * @returns {{ items: Array, unreadCount: number }} newest first; unreadCount counts every unread update, not just the listed ones
 */
export function buildRepresentativeUpdates({ submissions = [], messages = [], readAt = null, unreadMessages = 0, limit = MAX_UPDATES } = {}) {
    const read = time(readAt);
    const isUnread = at => !read || at > read;
    const items = [];
    for (const row of submissions) {
        const at = time(row.reviewed_at);
        if (!at) continue;
        if (row.status === 'approved') {
            items.push({ key: `approved-${row.id}`, kind: 'approved', title: 'A link was published', detail: String(row.title || ''), at, unread: isUnread(at), view: 'send', filter: 'approved' });
        } else if (row.status === 'rejected' && !row.resent_at) {
            // A link that was already sent again needs nothing more from the representative, so it stays out of the bell.
            items.push({ key: `rejected-${row.id}`, kind: 'rejected', title: 'A link needs changes', detail: String(row.title || ''), at, unread: isUnread(at), view: 'send', filter: 'rejected' });
        }
    }
    const latestAdmin = [...messages].reverse().find(message => message.sender_role === 'admin' && time(message.created_at));
    if (latestAdmin) {
        const at = time(latestAdmin.created_at);
        const waiting = Math.max(0, Number(unreadMessages) || 0);
        items.push({
            key: `message-${latestAdmin.id ?? ''}`, kind: 'message',
            title: waiting > 1 ? `${waiting} new messages from the admin team` : 'Message from the admin team',
            detail: String(latestAdmin.body || '').slice(0, 100), at,
            // A message the chat screen already showed is read, whatever the bell says.
            unread: waiting > 0 && isUnread(at), view: 'chat', filter: ''
        });
    }
    items.sort((a, b) => b.at - a.at);
    return {
        items: items.slice(0, Math.max(1, limit)).map(item => ({ ...item, at: item.at.toISOString() })),
        unreadCount: items.filter(item => item.unread).length
    };
}

/** "9+" when the number would not fit on the bell. */
export function bellCountLabel(count) {
    const number = Math.max(0, Number(count) || 0);
    return number > 9 ? '9+' : String(number);
}
