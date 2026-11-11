// Small values shared by the support API (api/support.js), the router (lib/team.js) and the pages (pages/team/support/*).
import { parseId } from './api-validate.js';
export const EMAIL_PATTERN = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
export const STATUS_LABEL = {
    bot: 'With bot', waiting_staff: 'Waiting for staff', open: 'Open', waiting_student: 'Waiting for student',
    escalated: 'Sent to admin', closed: 'Closed'
};
// "12" or 12 -> 12, anything else (0, -1, "abc", 1.5, true, [5], " 7 ", "1e1") -> null
export const toInt = parseId;
