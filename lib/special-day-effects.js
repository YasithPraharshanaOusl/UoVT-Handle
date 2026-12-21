// Calendar-driven visual celebrations for the public/student site.
// Fixed-date events repeat each year; lunar/observed dates are entered by Admin for each year.
export const SPECIAL_DAYS = Object.freeze([
    { id: 'new-year', label: 'New Year', icon: '🎆', message: 'Wishing you a bright, peaceful and successful new year.', monthDay: '01-01', durationDays: 1 },
    { id: 'thai-pongal', label: 'Thai Pongal', icon: '🌞', message: 'May this harvest festival bring gratitude, prosperity and joy.', monthDay: '01-14', durationDays: 1 },
    { id: 'valentines-day', label: "Valentine's Day", icon: '💗', message: 'Celebrate kindness, care and the people who matter.', monthDay: '02-14', durationDays: 1 },
    { id: 'womens-day', label: "International Women's Day", icon: '💜', message: 'Celebrating the achievements, strength and contributions of women.', monthDay: '03-08', durationDays: 1 },
    { id: 'sinhala-tamil-new-year', label: 'Sinhala & Tamil New Year', icon: '🌞', message: 'Wishing everyone a joyful, peaceful and prosperous New Year.', monthDay: '04-14', durationDays: 1 },
    { id: 'vesak', label: 'Vesak Poya Day', icon: '🏮', message: 'May Vesak inspire compassion, kindness and peace.', durationDays: 1, dateNote: 'Set the observed Poya date for each year.' },
    { id: 'poson', label: 'Poson Poya Day', icon: '🪷', message: 'May Poson bring wisdom, generosity and peace.', durationDays: 1, dateNote: 'Set the observed Poya date for each year.' },
    { id: 'asala', label: 'Esala Poya Day', icon: '🪷', message: 'Wishing you a peaceful and meaningful Esala Poya.', durationDays: 1, dateNote: 'Set the observed Poya date for each year.' },
    { id: 'ramadan', label: 'Ramadan', icon: '🌙', message: 'Ramadan Mubarak. Wishing you reflection, generosity and peace.', durationDays: 30, dateNote: 'Enter the locally observed first day; the effect continues for 30 days.' },
    { id: 'maha-shivaratri', label: 'Maha Shivaratri', icon: '🕉️', message: 'Wishing everyone a peaceful and meaningful Maha Shivaratri.', durationDays: 1, dateNote: 'Set the observed date for each year.' },
    { id: 'mens-day', label: "International Men's Day", icon: '🔷', message: 'Recognising positive contributions, wellbeing and responsibility.', monthDay: '11-19', durationDays: 1 },
    { id: 'deepavali', label: 'Deepavali', icon: '🪔', message: 'Wishing you a bright Deepavali filled with hope and joy.', durationDays: 1, dateNote: 'Set the observed date for each year.' },
    { id: 'teachers-day', label: "Teachers' Day", icon: '📚', message: 'Thank you to every teacher who inspires and helps others grow.', monthDay: '10-06', durationDays: 1, dateNote: 'Sri Lanka date by default; change it if your audience observes another date.' },
    { id: 'christmas-day', label: 'Christmas Day', icon: '🎄', message: 'Wishing our university community peace, warmth and learning this holiday season.', monthDay: '12-20', durationDays: 7 }
]);

export const AVURUDU_EFFECTS = Object.freeze([
    { id: 'bird', label: 'Koha flight', description: 'Natural wing strokes and a gentle flight path.' },
    { id: 'swing', label: 'Onchilla', description: 'A fixed-anchor village swing.' },
    { id: 'raban', label: 'Rabana', description: 'Subtle alternating drum strikes.' },
    { id: 'tug', label: 'Tug of war', description: 'Traditional rope game below the resource cards.' },
    { id: 'food', label: 'Avurudu food', description: 'Kiribath steam and traditional sweets.' },
    { id: 'sunrise', label: 'Sunrise', description: 'A visible sun with a slow upward reveal.' },
    { id: 'petals', label: 'Flower petals', description: 'Six gently drifting petals within the hero.' },
    { id: 'glow', label: 'Soft golden glow', description: 'Low-contrast warm light behind the hero.' }
]);
const AVURUDU_EFFECT_IDS = new Set(AVURUDU_EFFECTS.map(effect => effect.id));

export function avuruduEnabledEffects(schedule = {}) {
    const disabled = new Set(normalizeSpecialDaySchedule(schedule).avuruduDisabledEffects || []);
    return AVURUDU_EFFECTS.filter(effect => !disabled.has(effect.id)).map(effect => effect.id);
}

const DAY_MS = 86400000;
const LOCAL_OFFSET = '+05:30';
export function localDateTimeMs(value) {
    if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) || !validDate(value.slice(0,10))) return NaN;
    return Date.parse(value + ':00' + LOCAL_OFFSET);
}
export function validSpecialDayRange(range, year, id) {
    const start = localDateTimeMs(range?.start), end = localDateTimeMs(range?.end);
    const startYear = Number(String(range?.start || '').slice(0,4));
    return Number.isFinite(start) && Number.isFinite(end) && end > start && end - start <= 60 * DAY_MS &&
        (startYear === Number(year) || (id === 'new-year' && startYear === Number(year)-1 && range.start.slice(5,10) === '12-31'));
}

const EVENT_BY_ID = new Map(SPECIAL_DAYS.map(event => [event.id, event]));

function validDate(value, year = null) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00.000Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
        && (year === null || value.slice(0, 4) === String(year));
}

export function normalizeSpecialDaySchedule(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return { disabled: [] };
    const result = { disabled: [] };
    if (Array.isArray(input.disabled)) {
        result.disabled = [...new Set(input.disabled.filter(id => typeof id === 'string' && EVENT_BY_ID.has(id)))];
    }
    if (Array.isArray(input.avuruduDisabledEffects)) {
        const disabledEffects = [...new Set(input.avuruduDisabledEffects.filter(id =>
            typeof id === 'string' && AVURUDU_EFFECT_IDS.has(id)))];
        if (disabledEffects.length) result.avuruduDisabledEffects = disabledEffects;
    }
    const annualEntries = Object.entries(input).filter(([key, values]) =>
        key !== 'disabled' && /^20\d{2}$/.test(key) && values && typeof values === 'object' && !Array.isArray(values)
    ).sort(([a], [b]) => Number(a) - Number(b)).slice(-8);
    for (const [year, values] of annualEntries) {
        if (!/^20\d{2}$/.test(year) || !values || typeof values !== 'object' || Array.isArray(values)) continue;
        const dates = {};
        for (const [id, date] of Object.entries(values)) {
            if (EVENT_BY_ID.has(id) && validDate(date, year)) dates[id] = date;
        }
        if (Object.keys(dates).length) result[year] = dates;
    }
    const ranges = {};
    for (const [year, values] of Object.entries(input.ranges || {}).filter(([y,v]) => /^20\d{2}$/.test(y) && v && typeof v === 'object' && !Array.isArray(v)).sort().slice(-8)) {
        const valid = {};
        for (const [id, range] of Object.entries(values)) if (EVENT_BY_ID.has(id) && validSpecialDayRange(range, year, id)) valid[id] = { start: range.start, end: range.end };
        if (Object.keys(valid).length) ranges[year] = valid;
    }
    if (Object.keys(ranges).length) result.ranges = ranges;
    return result;
}

export function colomboDateString(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(now);
    const value = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return value.year + '-' + value.month + '-' + value.day;
}

export function specialDayDateForYear(event, year, schedule = {}) {
    const clean = normalizeSpecialDaySchedule(schedule);
    const override = clean[String(year)]?.[event.id];
    if (override) return override;
    return event.monthDay ? String(year) + '-' + event.monthDay : '';
}

export function getSpecialDaysForDate(schedule, today) {
    if (!validDate(today)) return [];
    const year = Number(today.slice(0, 4));
    const dayNumber = Date.parse(today + 'T00:00:00.000Z');
    const clean = normalizeSpecialDaySchedule(schedule);
    return SPECIAL_DAYS.filter(event => {
        if (clean.disabled.includes(event.id)) return false;
        const start = specialDayDateForYear(event, year, clean);
        if (!start) return false;
        const difference = (dayNumber - Date.parse(start + 'T00:00:00.000Z')) / DAY_MS;
        return Number.isInteger(difference) && difference >= 0 && difference < (event.durationDays || 1);
    }).map(({ id, label, icon, message }) => id === 'sinhala-tamil-new-year'
        ? { id, label, icon, message, effects: avuruduEnabledEffects(clean) }
        : { id, label, icon, message });
}

// Exact local-time windows use exclusive end times. Check adjacent years for
// New Year countdowns and events extending beyond midnight on 31 December.
export function specialDayWindowForYear(event, year, schedule = {}) {
    return specialDayWindowFromClean(event, year, normalizeSpecialDaySchedule(schedule));
}
function specialDayWindowFromClean(event, year, clean) {
    const date = clean[year]?.[event.id] || (event.monthDay ? year + '-' + event.monthDay : '');
    const custom = clean.ranges?.[year]?.[event.id];
    const target = date ? localDateTimeMs(date + 'T00:00') : NaN;
    if (custom) return { start: localDateTimeMs(custom.start), end: localDateTimeMs(custom.end), ...(event.id === 'new-year' && Number.isFinite(target) ? { countdownAt: target } : {}) };
    if (!Number.isFinite(target)) return null;
    const start = event.id === 'new-year' ? target - 5 * DAY_MS : target;
    return { start, end: target + (event.durationDays || 1)*DAY_MS, ...(event.id === 'new-year' ? { countdownAt: target } : {}) };
}
export function getSpecialDayTimeline(schedule, now = new Date()) {
    const ms = now.getTime(), year = Number(colomboDateString(now).slice(0,4));
    const clean = normalizeSpecialDaySchedule(schedule);
    const events = [], boundaries = [];
    for (const event of SPECIAL_DAYS) {
        if (clean.disabled.includes(event.id)) continue;
        for (const y of [year-1, year, year+1]) {
            const w = specialDayWindowFromClean(event, y, clean);
            if (!w) continue;
            if (w.start > ms) boundaries.push(w.start);
            if (w.end > ms) boundaries.push(w.end);
            if (ms < w.start || ms >= w.end || events.some(e => e.id === event.id)) continue;
            const { id, label, icon, message } = event;
            events.push({ id, label, icon, message, startsAt: w.start, endsAt: w.end,
                ...(id === 'new-year' ? { countdownAt: w.countdownAt } : {}),
                ...(id === 'sinhala-tamil-new-year' ? { effects: avuruduEnabledEffects(clean) } : {}) });
        }
    }
    return { events, nextChangeAt: boundaries.length ? Math.min(...boundaries) : null, serverTime: ms };
}
