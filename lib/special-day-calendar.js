// Sri Lankan official holiday calendar takes precedence over third-party predictions.
// All published dates are local dates; explicit administrator overrides always win.
import { createHash } from 'node:crypto';
import { colomboDateString, normalizeSpecialDaySchedule } from './special-day-effects.js';

const VERIFIED = Object.freeze({
    2026: { 'thai-pongal': '2026-01-15', 'maha-shivaratri': '2026-02-15', vesak: '2026-05-01', poson: '2026-06-29', asala: '2026-07-29', deepavali: '2026-11-08' },
    2027: { 'thai-pongal': '2027-01-15', 'maha-shivaratri': '2027-03-06', vesak: '2027-05-19', poson: '2027-06-18', asala: '2027-07-18', deepavali: '2027-10-28' }
});
const SOURCES = {
    2026: 'https://www.cbsl.gov.lk/en/node/19362',
    2027: 'https://www.cbsl.gov.lk/en/about/about-the-bank/bank-holidays-2027'
};
const months = ['january','february','march','april','may','june','july','august','september','october','november','december'];
const plainText = value => String(value || '').replace(/<[^>]*>/g, ' ').replace(/&(?:nbsp|#160|#x0*a0);/gi, ' ').replace(/&amp;|&#38;|&#x26;/gi, '&').replace(/\s+/g, ' ').trim();
const normalize = value => plainText(value).toLowerCase();
const holidayId = name => {
    const n = normalize(name).replace(/\s*\(.*?\)\s*$/,'').replace(/\b(?:festival|holiday)$/, '').trim();
    if (/^(?:sinhala|sinhalese)\s*(?:&|and)\s*tamil new year(?: day)?$/.test(n)) return 'sinhala-tamil-new-year';
    if (/^thai pongal(?: day)?$/.test(n)) return 'thai-pongal';
    if (/^(?:maha\s*)?shivaratri(?: day)?$/.test(n)) return 'maha-shivaratri';
    if (/^(?:deepavali|diwali|deepawali)(?: day)?$/.test(n)) return 'deepavali';
    if (/^vesak(?: full moon)?(?: poya)?(?: day)?$/.test(n)) return 'vesak';
    if (/^poson(?: full moon)?(?: poya)?(?: day)?$/.test(n)) return 'poson';
    if (/^(?:esala|asala)(?: full moon)?(?: poya)?(?: day)?$/.test(n)) return 'asala';
    if (/^sinhala\s*(?:&|and)\s*tamil new year day\b/.test(n)) return 'sinhala-tamil-new-year';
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
export function parseCalendarEntries(html, year) {
    if (!/^20\d{2}$/.test(String(year)) || !Array.from(String(html).matchAll(/<(?:h1|title)\b[^>]*>([\s\S]*?)<\/(?:h1|title)>/gi)).some(m => new RegExp('bank holidays for\\s+' + year + '\\b', 'i').test(normalize(m[1])))) return [];
    const entries = [], seen = new Set();
    for (const row of String(html).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
        const cells = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m => plainText(m[1]));
        if (cells.length < 2) continue;
        const match = cells[0].match(/^(?:(\d{1,2})\s+([a-z]+)|([a-z]+)\s+(\d{1,2}))/i);
        if (!match) continue;
        const month = months.indexOf((match[2] || match[3]).toLowerCase()) + 1;
        if (!month) continue;
        const date = year + '-' + String(month).padStart(2,'0') + '-' + String(match[1] || match[4]).padStart(2,'0');
        const day = new Date(date + 'T00:00:00Z');
        if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0,10) !== date) continue;
        const joined = cells.slice(1).join(' ');
        const tail = joined.match(/\s+((?:[bpm]\s*\.?\s*){1,3})$/i);
        const flags = tail ? [...tail[1].toUpperCase().matchAll(/[BPM]/g)].map(v => v[0]) : [];
        const name = (tail ? joined.slice(0,tail.index) : joined).trim();
        if (!name || name.length > 180) continue;
        const key = date + ':' + name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const weekday = cells[0].match(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i)?.[1] || '';
        entries.push({ date, name, weekday, bank: flags.includes('B'), public: flags.includes('P'), mercantile: flags.includes('M'), flagsKnown: Boolean(tail), themeId: holidayId(name) });
    }
    return entries;
}
export function parseOfficialCalendar(html, year) {
    const dates = {}, ambiguous = new Set();
    for (const entry of parseCalendarEntries(html, year)) {
        const id = entry.themeId;
        if (!id) continue;
        if (dates[id] && dates[id] !== entry.date) ambiguous.add(id);
        dates[id] = entry.date;
    }
    for (const id of ambiguous) delete dates[id];
    return cleanDates(year, dates);
}
export function officialCalendarUrl(year) {
    year = Number(year);
    if (!Number.isInteger(year) || year < 2000 || year > 2099) throw new Error('Invalid calendar year');
    return SOURCES[year] || 'https://www.cbsl.gov.lk/en/about/about-the-bank/bank-holidays-' + year;
}
export async function fetchOfficialCalendar(year, { fetchImpl = globalThis.fetch } = {}) {
    const url = officialCalendarUrl(year);
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(6000), redirect: 'error', headers: { Accept: 'text/html' } });
    if (!response.ok) throw new Error('CBSL calendar could not be fetched (HTTP ' + response.status + ').');
    const html = await response.text();
    if (html.length > 2_000_000) throw new Error('The CBSL calendar is too large.');
    const entries = parseCalendarEntries(html, year);
    const dates = parseOfficialCalendar(html, year);
    if (entries.length < 18 || entries.length > 100 || !['vesak','poson','asala','thai-pongal','maha-shivaratri','deepavali','sinhala-tamil-new-year'].every(id => dates[id])) throw new Error('Calendar validation failed. Check the year and CBSL page format.');
    const fingerprint = createHash('sha256').update(JSON.stringify({ year: Number(year), entries, dates })).digest('hex');
    return { year: Number(year), source: url, entries, dates, fingerprint, fetchedAt: new Date().toISOString() };
}

const GOOGLE_SOURCE = 'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent('en.lk#holiday@group.v.calendar.google.com') + '/events';
export async function fetchGoogleCalendar(year, { fetchImpl = globalThis.fetch, key = process.env.GOOGLE_CALENDAR_API_KEY } = {}) {
    officialCalendarUrl(year);
    if (!key) throw new Error('Google Calendar is not configured');
    const entries = [], seen = new Set();
    let token;
    for (let page = 0; page < 3; page++) {
        const url = new URL(GOOGLE_SOURCE);
        for (const [k,v] of Object.entries({key, timeMin: year+'-01-01T00:00:00+05:30', timeMax: (Number(year)+1)+'-01-01T00:00:00+05:30', singleEvents:'true', orderBy:'startTime', maxResults:'250', timeZone:'Asia/Colombo'})) url.searchParams.set(k,v);
        if (token) url.searchParams.set('pageToken',token);
        const response = await fetchImpl(url, {signal:AbortSignal.timeout(6000),redirect:'error'});
        if (!response.ok) throw new Error('Google Calendar HTTP '+response.status);
        const data = await response.json();
        if (!Array.isArray(data.items)) throw new Error('Invalid Google Calendar response');
        for (const item of data.items) {
            const date = item.start?.date, name = item.summary;
            if (item.status === 'cancelled' || typeof name !== 'string' || name.length > 180 || typeof date !== 'string' || !date.startsWith(year+'-') || !/^20\d{2}-\d{2}-\d{2}$/.test(date)) continue;
            const day = new Date(date+'T00:00:00Z');
            if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0,10)!==date) continue;
            const id = date+':'+name.toLowerCase();
            if (seen.has(id)) continue;
            seen.add(id);
            entries.push({date,name,weekday:'',bank:false,public:false,mercantile:false,flagsKnown:false,themeId:holidayId(name)});
        }
        token = data.nextPageToken;
        if (!token) break;
    }
    if (token || entries.length < 18 || entries.length > 100) throw new Error('Incomplete Google calendar');
    const dates = {}, ambiguous = new Set();
    for (const entry of entries) {
        const id = entry.themeId;
        if (!id) continue;
        if (dates[id] && dates[id] !== entry.date) ambiguous.add(id);
        dates[id] = entry.date;
    }
    for (const id of ambiguous) delete dates[id];
    const clean = cleanDates(year, dates);
    if (!clean.vesak || !clean.poson || !clean.asala) throw new Error('Google holiday mapping incomplete: ' + Object.keys(clean).join(', '));
    // Keep verified defaults for unmapped occasions; never infer an unknown holiday date.
    for (const [id,date] of Object.entries(VERIFIED[year] || {})) if (!clean[id]) clean[id] = date;
    return {year:Number(year),source:GOOGLE_SOURCE,entries,dates:clean,fingerprint:createHash('sha256').update(JSON.stringify({year:Number(year),entries,dates:clean})).digest('hex'),fetchedAt:new Date().toISOString()};
}

export function normalizePublishedCalendars(input) {
    const output = {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) return output;
    for (const [year, item] of Object.entries(input).filter(([y]) => /^20\d{2}$/.test(y)).sort().slice(-8)) {
        if (!item || typeof item !== 'object' || ![officialCalendarUrl(year), GOOGLE_SOURCE].includes(item.source)) continue;
        const dates = cleanDates(year, item.dates || {});
        if (!dates.vesak || !dates.poson || !dates.asala) continue;
        const entries = Array.isArray(item.entries) ? item.entries.slice(0,100).filter(entry => entry && typeof entry.name === 'string' && entry.name.length <= 180 && /^20\d{2}-\d{2}-\d{2}$/.test(entry.date) && entry.date.startsWith(year + '-')).map(entry => ({
            date: entry.date, name: entry.name, weekday: String(entry.weekday || '').slice(0,10),
            bank: entry.bank === true, public: entry.public === true, mercantile: entry.mercantile === true,
            flagsKnown: entry.flagsKnown === true, themeId: holidayId(entry.name)
        })) : [];
        output[year] = { dates, entries, source: item.source, fetchedAt: typeof item.fetchedAt === 'string' && Number.isFinite(Date.parse(item.fetchedAt)) ? item.fetchedAt : '', fingerprint: /^[a-f0-9]{64}$/.test(item.fingerprint || '') ? item.fingerprint : '' };
    }
    return output;
}
// Public and admin page reads never wait for an external website.
export async function getPublishedCalendar(year, { saved = {} } = {}) {
    year = Number(year);
    const stored = normalizePublishedCalendars(saved)[year];
    if (stored) return { ...stored, status: 'saved' };
    return VERIFIED[year] ? { dates: VERIFIED[year], source: SOURCES[year], status: 'verified' }
        : { dates: {}, source: '', status: 'unavailable' };
}
export const CALENDAR_SYNC_INTERVAL_MS = 21 * 86400000;
export function calendarSyncDue(attempt, now = Date.now()) {
    const last = Date.parse(attempt?.at || '');
    return !Number.isFinite(last) || now - last >= CALENDAR_SYNC_INTERVAL_MS;
}
// Separate per-year settings keys keep imported data independent of admin overrides.
export async function syncOfficialCalendar(store, year, { actor = 'calendar-sync', fetchImpl = globalThis.fetch, now = new Date(), provider = 'auto' } = {}) {
    let snapshot;
    try {
        if (provider === 'google') snapshot = await fetchGoogleCalendar(year, { fetchImpl });
        else if (process.env.GOOGLE_CALENDAR_API_KEY) {
            try { snapshot = await fetchGoogleCalendar(year, { fetchImpl }); }
            catch (error) { console.warn('Google holiday calendar unavailable; trying CBSL', error?.name, /^(Google |Invalid Google|Incomplete Google)/.test(error?.message || '') ? error.message : 'Network or response error'); }
        }
        if (!snapshot) snapshot = await fetchOfficialCalendar(year, { fetchImpl });
        await store.updateSystemSettings({ specialDayCalendar: snapshot, specialDayCalendarAttempt: { year, at: now.toISOString(), status: 'success' } }, actor);
        return { year, status: 'success', count: snapshot.entries.length };
    } catch (error) {
        console.error('Holiday calendar sync failed', { year, provider, reason: /^(Google |Invalid Google|Incomplete Google|CBSL calendar|Calendar validation)/.test(error?.message || '') ? error.message : 'Network, response or storage error', type: error?.name });
        await store.updateSystemSettings({ specialDayCalendarAttempt: { year, at: now.toISOString(), status: 'failed' } }, actor);
        return { year, status: 'failed', message: 'Holiday calendar sync failed. The previous calendar is unchanged.' };
    }
}
export async function syncDueCalendars(store, { actor = 'calendar-cron', now = new Date(), fetchImpl = globalThis.fetch } = {}) {
    const settings = await store.getSystemSettings();
    const year = Number(colomboDateString(now).slice(0,4));
    // Check only current and next year, in parallel, with a bounded network timeout.
    return Promise.all([year, year + 1].filter(y => y <= 2099 && calendarSyncDue(settings.specialDayCalendarAttempts?.[y], now.getTime()))
        .map(y => syncOfficialCalendar(store, y, { actor, now, fetchImpl })));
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
