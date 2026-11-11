// Birthday detection for the special birthday look (pages/js/birthday.js, pages/css/birthday.css).
// Sri Lanka time decides what "today" is, so a student sees the celebration on their birthday and not a few hours early or late.
const TIME_ZONE = 'Asia/Colombo';

export function colomboToday(now = new Date()) {
    // en-CA formats as YYYY-MM-DD
    const text = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    const [year, month, day] = text.split('-').map(Number);
    return { year, month, day, text };
}

const isLeap = year => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

// dateOfBirth: 'YYYY-MM-DD'. A 29 February birthday is celebrated on 28 February in years that have no 29th.
export function isBirthdayToday(dateOfBirth, now = new Date()) {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateOfBirth || ''));
    if (!match) return false;
    const month = Number(match[2]);
    let day = Number(match[3]);
    const today = colomboToday(now);
    if (month === 2 && day === 29 && !isLeap(today.year)) day = 28;
    return today.month === month && today.day === day;
}

export function ageToday(dateOfBirth, now = new Date()) {
    const match = /^(\d{4})/.exec(String(dateOfBirth || ''));
    if (!match) return null;
    const age = colomboToday(now).year - Number(match[1]);
    return age > 0 && age < 120 ? age : null;
}
