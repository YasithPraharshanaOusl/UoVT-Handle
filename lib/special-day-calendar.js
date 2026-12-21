// Sri Lankan official holiday calendar takes precedence over third-party predictions.
// All published dates are local dates; explicit administrator overrides always win.
import { normalizeSpecialDaySchedule } from './special-day-effects.js';

const VERIFIED = Object.freeze({
    2026: { 'thai-pongal': '2026-01-15', 'maha-shivaratri': '2026-02-15', vesak: '2026-05-01', poson: '2026-06-29', asala: '2026-07-29', deepavali: '2026-11-08' },
    2027: { 'thai-pongal': '2027-01-15', 'maha-shivaratri': '2027-03-06', vesak: '2027-05-19', poson: '2027-06-18', asala: '2027-07-18', deepavali: '2027-10-28' }
});
const SOURCES = {
    2026: 'https://www.cbsl.gov.lk/en/node/19362',
    2027: 'https://www.cbsl.gov.lk/en/about/about-the-bank/bank-holidays-2027'
};
const months = ['january','february','march','april','may','june','july','august','september','october','november','december'];
const normalize = value => String(value || '').replace(/<[^>]*>/g, ' ').replace(/&(?:nbsp|amp);|&#160;/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
const holidayId = name => {
    const n = normalize(name);
    if (/^vesak full moon poya day\b/.test(n)) return 'vesak';
    if (/^poson full moon poya day\b/.test(n)) return 'poson';
    if (/^esala full moon poya day\b/.test(n)) return 'asala';
    if (/^(?:tamil )?thai pongal day\b/.test(n)) return 'thai-pongal';
    if (/^maha\s*shiv?arath?ri day\b|^maha\s*sivarathri day\b/.test(n)) return 'maha-shivaratri';
    if (/^deep[ae][vw]ali(?: festival)? day\b/.test(n)) return 'deepavali';
    return '';
};
function cleanDates(year, dates) {
    return normalizeSpecialDaySchedule({ [year]: dates })[year] || {};
}
export function parseOfficialCalendar(html, year) {
    if (!new RegExp('bank holidays for\\s+' + year, 'i').test(normalize(html))) return {};
    const dates = {};
    const ambiguous = new Set();
    for (const row of String(html).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
        const cells = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m => normalize(m[1]));
        if (cells.length < 2) continue;
        const id = holidayId(cells[1]);
        const match = cells[0].match(/^(?:(\d{1,2})\s+([a-z]+)|([a-z]+)\s+(\d{1,2}))/);
        if (!id || !match) continue;
        const month = months.indexOf(match[2] || match[3]) + 1;
        if (!month) continue;
        const date = year + '-' + String(month).padStart(2,'0') + '-' + String(match[1] || match[4]).padStart(2,'0');
        if (dates[id] && dates[id] !== date) ambiguous.add(id);
        dates[id] = date;
    }
    for (const id of ambiguous) delete dates[id];
    return cleanDates(year, dates);
}
const cache = new Map();
export async function getPublishedCalendar(year, { fetchImpl = globalThis.fetch, refresh = false } = {}) {
    year = Number(year);
    if (!Number.isInteger(year) || year < 2000 || year > 2099) return { dates: {}, source: '', status: 'unavailable' };
    const previous = cache.get(year);
    if (!refresh && previous && previous.expires > Date.now()) return previous.promise;
    if (VERIFIED[year] && !refresh) return { dates: VERIFIED[year], source: SOURCES[year], status: 'verified' };
    const url = SOURCES[year] || 'https://www.cbsl.gov.lk/en/about/about-the-bank/bank-holidays-' + year;
    const promise = (async () => {
        try {
            const response = await fetchImpl(url, { signal: AbortSignal.timeout(3000), redirect: 'error', headers: { Accept: 'text/html' } });
            if (!response.ok) throw new Error('Calendar unavailable');
            const html = await response.text();
            if (html.length > 2_000_000) throw new Error('Calendar too large');
            const dates = parseOfficialCalendar(html, year);
            if (!dates.vesak || !dates.poson || !dates.asala) throw new Error('Calendar incomplete');
            return { dates: { ...VERIFIED[year], ...dates }, source: url, status: 'verified' };
        } catch {
            const fallback = previous?.value?.dates || VERIFIED[year] || {};
            return { dates: fallback, source: Object.keys(fallback).length ? url : '', status: Object.keys(fallback).length ? 'verified' : 'unavailable' };
        }
    })();
    cache.set(year, { promise, expires: Date.now() + 3600000, value: previous?.value });
    const value = await promise;
    cache.set(year, { promise: Promise.resolve(value), expires: Date.now() + (value.status === 'verified' ? 86400000 : 3600000), value });
    return value;
}
// Optional international provider: suggestions only. Do not replace locally published
// dates, and do not mistake Eid for the first day of Ramadan.
export async function getInternationalSuggestions(year, { key = process.env.CALENDARIFIC_API_KEY, fetchImpl = globalThis.fetch } = {}) {
    if (!key) return { status: 'not-configured', dates: {} };
    try {
        const url = new URL('https://calendarific.com/api/v2/holidays');
        url.searchParams.set('api_key', key); url.searchParams.set('country', 'LK'); url.searchParams.set('year', String(year));
        const response = await fetchImpl(url, { signal: AbortSignal.timeout(4000), redirect: 'error' });
        if (!response.ok) throw new Error('Provider unavailable');
        const data = await response.json();
        const dates = {};
        const duplicates = new Set();
        for (const item of (Array.isArray(data?.response?.holidays) ? data.response.holidays : [])) {
            const id = /^ramadan (?:start|begins)\b/i.test(item.name || '') ? 'ramadan' : holidayId(item.name);
            const date = item.date?.iso;
            if (!id || typeof date !== 'string') continue;
            if (dates[id] && dates[id] !== date) duplicates.add(id);
            dates[id] = date;
        }
        for (const id of duplicates) delete dates[id];
        return { status: 'review', dates: cleanDates(year, dates) };
    } catch { return { status: 'unavailable', dates: {} }; }
}
export function mergePublishedCalendar(schedule, year, published) {
    const clean = normalizeSpecialDaySchedule(schedule);
    return { ...clean, [year]: { ...published.dates, ...clean[year] } };
}
