// Small values shared by the support API (api/support.js), the router (lib/team.js) and the pages (pages/team/support/*).
export const EMAIL_PATTERN = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
export const STATUS_LABEL = {
    bot: 'With bot', waiting_staff: 'Waiting for staff', open: 'Open', waiting_student: 'Waiting for student',
    escalated: 'Sent to admin', closed: 'Closed'
};
// "12" -> 12, anything else (0, -1, "abc", 1.5) -> null
export const toInt = value => { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : null; };
