import { escapeHtml as e } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { SPECIAL_DAYS, AVURUDU_EFFECTS, avuruduEnabledEffects, normalizeSpecialDaySchedule, colomboDateString, specialDayDateForYear, getSpecialDayTimeline, specialDayWindowForYear, validSpecialDayRange } from '../../../lib/special-day-effects.js';

import { getPublishedCalendar, mergePublishedCalendar, getInternationalSuggestions, syncOfficialCalendar, officialCalendarUrl, CALENDAR_SYNC_INTERVAL_MS } from '../../../lib/special-day-calendar.js';

async function fetchRamadanSuggestion(year) {
    const response = await fetch('https://api.aladhan.com/v1/gToH/01-01-' + year + '?calendarMethod=UAQ', {signal: AbortSignal.timeout(5000), redirect:'error'});
    if (!response.ok) throw new Error('Islamic calendar unavailable');
    const data = await response.json();
    const hijriYear = Number(data.data?.hijri?.year);
    if (!Number.isInteger(hijriYear) || hijriYear < 1300 || hijriYear > 1600) throw new Error('Invalid Hijri year');
    const results = await Promise.all([hijriYear,hijriYear+1].map(async y => {
        const res = await fetch('https://api.aladhan.com/v1/hToG/01-09-' + y + '?calendarMethod=UAQ', {signal:AbortSignal.timeout(5000),redirect:'error'});
        if (!res.ok) throw new Error('Islamic calendar unavailable');
        const json = await res.json();
        const date = String(json.data?.gregorian?.date || '').split('-').reverse().join('-');
        return validDay(date) && date.startsWith(year+'-') ? date : '';
    }));
    const dates = results.filter(Boolean);
    if (dates.length !== 1) throw new Error('Ramadan date requires manual review');
    return dates[0];
}

const HERE = '/team/admin/special-days';
const validDay = value => {
    if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00.000Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export default async function specialDaySettingsPage(req, res) {
    const store = req.app.locals.portalStore;
    if (!await adminMay(req, store, 'admin.settings.manage')) return res.redirect(302, '/team/admin/login');

    try {
        await store.initialize();
        const actor = (await adminUsername(store)) || 'admin';
        const today = colomboDateString();
        const currentYear = Number(today.slice(0, 4));
        const yearValue = req.method === 'POST' ? req.body?.year : req.query?.year;
        const year = /^20\d{2}$/.test(String(yearValue || '')) ? Number(yearValue) : currentYear;
        if (year < currentYear - 1 || year > currentYear + 5) return res.status(400).send('Choose a year from last year to five years ahead.');

        if (req.method === 'POST') {
            if (req.body?.action === 'fetch-islamic-calendar') {
                if (req.headers?.['sec-fetch-site'] === 'cross-site') return res.status(403).send('Cross-site requests are not allowed.');
                try {
                    const date = await fetchRamadanSuggestion(year);
                    const settings = await store.getSystemSettings();
                    const schedule = normalizeSpecialDaySchedule(settings.specialDaySchedule);
                    if (!schedule[String(year)]?.ramadan && !schedule.ranges?.[year]?.ramadan?.start) {
                        await store.updateSystemSettings({ specialDaySchedule: { ...schedule, [String(year)]: { ...schedule[String(year)], ramadan: date } } }, actor);
                    }
                    return res.redirect(303, HERE + '?' + new URLSearchParams({year:String(year), islamicSaved:date}).toString());
                } catch {
                    return res.redirect(303, HERE + '?year=' + year + '&islamicFailed=1');
                }
            }
            if (['fetch-calendar', 'fetch-google-calendar'].includes(req.body?.action)) {
                // Reject cross-site form submissions; only authenticated admins may sync.
                if (req.headers?.['sec-fetch-site'] === 'cross-site') return res.status(403).send('Cross-site requests are not allowed.');
                const provider = req.body.action === 'fetch-google-calendar' ? 'google' : 'auto';
                const result = await syncOfficialCalendar(store, year, { actor, provider });
                if (result.status === 'success') {
                    await store.recordSecurityEvent({ eventType: 'special_day_calendar_synced', actor, detail: 'Holiday calendar synchronized for ' + year + ' (' + result.count + ' holidays).' }).catch(() => {});
                }
                return res.redirect(303, HERE + '?' + new URLSearchParams({ year: String(year), sync: result.status, provider }).toString());
            }
            if (String(req.body?.action || '') !== 'save') return res.status(400).send('Unsupported special-day settings action.');
            const settings = await store.getSystemSettings();
            const schedule = normalizeSpecialDaySchedule(settings.specialDaySchedule);
            const yearRanges = { ...(schedule.ranges?.[year] || {}) };
            const yearDates = { ...(schedule[String(year)] || {}) };
            const enabled = new Set((Array.isArray(req.body?.enabled)
                ? req.body.enabled : req.body?.enabled == null ? [] : [req.body.enabled])
                .filter(value => typeof value === 'string'));
            for (const event of SPECIAL_DAYS) {
                const start = req.body?.['start_' + event.id] || '';
                const end = req.body?.['end_' + event.id] || '';
                if (start || end) {
                    if (!validSpecialDayRange({ start, end }, year, event.id)) return res.status(400).send('Invalid time range for ' + event.label + '. Enter both times, end after start, maximum 60 days. No changes saved.');
                    yearRanges[event.id] = { start, end };
                } else delete yearRanges[event.id];
                const raw = req.body?.['date_' + event.id];
                const date = typeof raw === 'string' ? raw.trim() : '';
                if (!date) {
                    delete yearDates[event.id];
                } else {
                    if (!validDay(date) || Number(date.slice(0, 4)) !== year) {
                        return res.status(400).send('A special-day date is invalid or does not belong to the selected year. Your previous schedule was not changed.');
                    }
                    yearDates[event.id] = date;
                }
            }
            const nextSchedule = { ...schedule, disabled: SPECIAL_DAYS.filter(event => !enabled.has(event.id)).map(event => event.id) };
            if (req.body?.avurudu_effects_present === '1') {
                const selectedEffects = new Set((Array.isArray(req.body?.avurudu_effect)
                    ? req.body.avurudu_effect : req.body?.avurudu_effect == null ? [] : [req.body.avurudu_effect])
                    .filter(value => typeof value === 'string'));
                nextSchedule.avuruduDisabledEffects = AVURUDU_EFFECTS
                    .filter(effect => !selectedEffects.has(effect.id)).map(effect => effect.id);
            }
            if (Object.keys(yearDates).length) nextSchedule[String(year)] = yearDates;
            else delete nextSchedule[String(year)];
            nextSchedule.ranges = { ...schedule.ranges, [year]: yearRanges };
            await store.updateSystemSettings({ specialDaySchedule: nextSchedule }, actor);
            await store.recordSecurityEvent({
                eventType: 'special_day_schedule_updated',
                actor,
                detail: 'Admin updated the special-day calendar and Avurudu decorations for ' + year + '.'
            });
            return res.redirect(303, HERE + '?' + new URLSearchParams({ year: String(year), saved: '1' }).toString());
        }
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');

        const settings = await store.getSystemSettings();
        const schedule = normalizeSpecialDaySchedule(settings.specialDaySchedule);
        const disabled = new Set(schedule.disabled);
        const published = await getPublishedCalendar(year, { saved: settings.specialDayCalendars });
        const attempt = settings.specialDayCalendarAttempts?.[year];
        const syncDate = value => value && Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Colombo', dateStyle:'medium', timeStyle:'short'}).format(new Date(value)) : 'Not yet synchronized';
        const nextCheck = attempt?.at ? syncDate(new Date(Date.parse(attempt.at) + CALENDAR_SYNC_INTERVAL_MS).toISOString()) : 'Next maintenance run';
        const entries = published.entries || [];
        const holidaysTable = entries.length ? `<details class="sd-admin-holiday-list"><summary>View ${entries.length} saved holidays</summary><div class="sd-admin-table-wrap"><table><caption class="admin-sr-only">Saved holidays</caption><thead><tr><th scope="col">Date</th><th scope="col">Holiday</th><th scope="col">Type</th></tr></thead><tbody>${entries.map(item => '<tr><td>' + e(item.date) + '</td><td>' + e(item.name) + '</td><td>' + e(item.flagsKnown ? [item.bank && 'Bank', item.public && 'Public', item.mercantile && 'Mercantile'].filter(Boolean).join(' · ') : 'Unspecified') + '</td></tr>').join('')}</tbody></table></div></details>` : '';
        let islamicSuggestion = validDay(req.query?.islamicSaved) ? req.query.islamicSaved : '', islamicFailed = req.query?.islamicFailed === '1';
        if (req.query?.islamic === '1') {
            try { islamicSuggestion = await fetchRamadanSuggestion(year); }
            catch { islamicFailed = true; }
        }
        const suggestions = req.query?.suggestions === '1' ? await getInternationalSuggestions(year) : null;
        const effectiveSchedule = mergePublishedCalendar(schedule, year, published);
        const currentSchedule = year === currentYear ? effectiveSchedule : mergePublishedCalendar(effectiveSchedule, currentYear, await getPublishedCalendar(currentYear, { saved: settings.specialDayCalendars }));
        const activeToday = getSpecialDayTimeline(currentSchedule).events;
        const enabledAvurudu = new Set(avuruduEnabledEffects(schedule));
        const nowMs = Date.now();
        const activeForYear = new Set(SPECIAL_DAYS.filter(event => {
            const w = specialDayWindowForYear(event, year, effectiveSchedule);
            return !disabled.has(event.id) && w && nowMs >= w.start && nowMs < w.end;
        }).map(event => event.id));
        const effectiveDates = new Map(SPECIAL_DAYS.map(event => [event.id, specialDayDateForYear(event, year, effectiveSchedule)]));
        const enabledCount = SPECIAL_DAYS.length - disabled.size;
        const missingCount = SPECIAL_DAYS.filter(event => !disabled.has(event.id) && !effectiveDates.get(event.id) && !schedule.ranges?.[year]?.[event.id]).length;
        const readyCount = enabledCount - missingCount;
        const avuruduDate = effectiveDates.get('sinhala-tamil-new-year');
        const avuruduStatus = disabled.has('sinhala-tamil-new-year') ? 'Disabled'
            : activeForYear.has('sinhala-tamil-new-year') ? 'Active now' : 'Scheduled';
        const dateLabel = value => value ? new Intl.DateTimeFormat('en-GB', {
            day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
        }).format(new Date(value + 'T00:00:00Z')) : 'Not configured';

        const effectRows = AVURUDU_EFFECTS.map(effect => `
            <label class="sd-admin-effect">
                <input type="checkbox" name="avurudu_effect" value="${e(effect.id)}"${enabledAvurudu.has(effect.id) ? ' checked' : ''}>
                <span class="sd-admin-switch" aria-hidden="true"></span>
                <span><strong>${e(effect.label)}</strong><small>${e(effect.description)}</small></span>
            </label>`).join('');
        // Sort by observed occasion date, not the decorative activation window.
        // Unconfirmed movable occasions follow dated occasions.
        const occasionSortDate = event => effectiveDates.get(event.id) || schedule.ranges?.[year]?.[event.id]?.start?.slice(0, 10) || '9999-12-31';
        const orderedOccasions = [...SPECIAL_DAYS].sort((a, b) =>
            occasionSortDate(a).localeCompare(occasionSortDate(b)) || a.label.localeCompare(b.label));
        const eventRows = orderedOccasions.map(event => {
            const savedDate = schedule[String(year)]?.[event.id] || '';
            const fixedDate = published.dates[event.id] || (event.monthDay ? String(year) + '-' + event.monthDay : '');
            const range = schedule.ranges?.[year]?.[event.id] || {};
            const window = specialDayWindowForYear(event, year, effectiveSchedule);
            const timeLabel = value => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
            const source = event.id === 'ramadan' && savedDate && !range.start ? 'Configured date · confirm local moon sighting' : range.start ? 'Custom time range' : savedDate ? 'Admin override' : published.dates[event.id] ? (published.source?.startsWith('https://www.googleapis.com/') ? 'Google holiday calendar' : 'Sri Lanka official calendar') : fixedDate ? 'Annual default' : 'Manual confirmation required';
            const suggestion = event.id === 'ramadan' ? islamicSuggestion || suggestions?.dates[event.id] : suggestions?.dates[event.id];
            const isDisabled = disabled.has(event.id);
            const state = isDisabled ? 'disabled' : !window ? 'missing' : Date.now() >= window.end ? 'completed' : Date.now() >= window.start ? 'active' : 'scheduled';
            const status = { disabled: 'Disabled', active: 'Active now', missing: 'Needs a date', scheduled: 'Upcoming', completed: 'Completed' }[state];
            const hint = fixedDate ? 'Default: ' + dateLabel(fixedDate) + '. Leave blank to use it.' : event.dateNote || 'Enter the locally observed date.';
            return `<article class="sd-admin-event" data-sd-event data-name="${e(event.label.toLowerCase())}" data-fixed-date="${e(fixedDate)}" data-original-date="${e(savedDate)}" data-original-start="${e(range.start || '')}" data-original-end="${e(range.end || '')}" data-window-label="${e(window ? timeLabel(window.start) + ' – ' + timeLabel(window.end) : 'Not configured')}" data-active-today="${activeForYear.has(event.id) ? '1' : '0'}" data-original-state="${state}" data-state="${state}" data-original-enabled="${isDisabled ? "0" : "1"}">
                <div class="sd-admin-event-main">
                    <span class="sd-admin-event-icon" aria-hidden="true">${e(event.icon)}</span>
                    <div class="sd-admin-event-name"><strong>${e(event.label)}</strong><small>${e(source)} · ${event.durationDays || 1} ${event.durationDays === 1 ? 'day' : 'days'}</small><a class="sd-admin-event-preview" href="/?ullmsThemePreview=${e(event.id)}" target="_blank" rel="noopener" aria-label="Preview ${e(event.label)} theme">Preview theme ↗</a></div>
                </div>
                <div class="sd-admin-date">
                    <label for="date-${e(event.id)}">Date override for ${year}</label>
                    <input id="date-${e(event.id)}" type="date" name="date_${e(event.id)}" value="${e(savedDate)}" min="${year}-01-01" max="${year}-12-31" aria-describedby="hint-${e(event.id)}">
                    <small id="hint-${e(event.id)}">${e(hint)}</small>
                </div>
                <div class="sd-admin-state">
                    <span class="sd-admin-status" data-sd-status>${status}</span>
                    <small data-sd-effective>${e(window ? timeLabel(window.start) + ' – ' + timeLabel(window.end) : 'Not configured')}</small>
                </div>
                <label class="sd-admin-toggle">
                    <input type="checkbox" name="enabled" value="${e(event.id)}"${isDisabled ? '' : ' checked'} aria-label="Enable ${e(event.label)}">
                    <span class="sd-admin-switch" aria-hidden="true"></span><span class="sd-admin-toggle-label">Enabled</span>
                </label>
                <details class="sd-admin-range"${range.start ? ' open' : ''}>
                    <summary>Custom start &amp; end time</summary>
                    <div class="sd-admin-range-fields">
                       <label>Start (Sri Lanka)<input type="datetime-local" name="start_${e(event.id)}" value="${e(range.start || '')}"></label>
                       <label>End (exclusive)<input type="datetime-local" name="end_${e(event.id)}" value="${e(range.end || '')}"></label>
                    </div>
                    <small>Leave both empty to use the calendar date and default duration. Maximum 60 days.${event.id === 'new-year' ? ' Countdown starts 5 days before New Year by default.' : ''}</small>
                </details>
                ${suggestion ? '<div class="sd-admin-suggestion">' + (event.id === 'ramadan' && islamicSuggestion ? 'AlAdhan estimate (confirm local moon sighting): ' : 'International suggestion: ') + e(dateLabel(suggestion)) + (fixedDate && suggestion !== fixedDate ? ' · differs from local calendar' : '') + ' <button type="button" class="sd-admin-secondary" data-use-date="' + e(suggestion) + '">Use as override</button></div>' : ''}
            </article>`;
        }).join('');

        const body = `<!doctype html><html lang="en"><head>${adminHead('Special-day effects')}<link href="/css/management-workspace.css" rel="stylesheet"><link href="/css/special-day-admin.css" rel="stylesheet"><script src="/js/special-day-admin.js" defer></script></head><body>
        ${adminTopbar('special-days')}
        <main id="admin-main" tabindex="-1" class="admin-container mgmt-page sd-admin-page">
            <header class="mgmt-page-head sd-admin-heading"><div><h1>Special-day effects</h1><p>Manage seasonal themes, annual observances and live previews for ULLMS.</p></div><span class="sd-admin-year-chip">${year}</span></header>
            ${req.query?.sync === 'success' ? '<p class="admin-alert success" role="status">Holiday calendar fetched and saved successfully. Manual overrides were kept.</p>' : req.query?.sync === 'failed' ? '<p class="admin-alert" role="alert">' + (req.query?.provider === 'google' ? 'Google Calendar' : 'Holiday calendar') + ' sync failed. Your previous calendar is unchanged. Try again later or enter dates manually.</p>' : ''}
            ${req.query?.saved === '1' ? '<p class="admin-alert success" role="status">Special-day settings saved successfully.</p>' : ''}
            <div data-p1-views data-p1-default="${req.query?.saved === "1" ? "calendar" : req.query?.sync ? "sync" : "overview"}"><nav class="p1-view-nav" aria-label="Special-day sections"><button type="button" data-p1-tab="overview">Overview</button><button type="button" data-p1-tab="calendar">Calendar</button><button type="button" data-p1-tab="themes">Theme settings</button><button type="button" data-p1-tab="sync">Synchronization</button></nav><section data-p1-view="overview"><section class="sd-admin-stats" aria-label="Saved calendar summary">
                <article><span>Enabled occasions</span><strong>${enabledCount}<small> / ${SPECIAL_DAYS.length}</small></strong><p>Across all years</p></article>
                <article><span>Scheduled in ${year}</span><strong>${readyCount}</strong><p>Enabled with a valid schedule</p></article>
                <article class="sd-admin-stat-warning"><span>Dates to configure</span><strong>${missingCount}</strong><p>Enabled occasions in ${year}</p></article>
                <article><span>Active now</span><strong>${activeToday.length}</strong><p>${e(activeToday.length ? activeToday.map(event => event.label).join(', ') : 'No active occasions')}</p></article>
            </section>
            <form method="GET" action="${HERE}" class="sd-admin-year-form">
                <div><label for="sd-year">Calendar year</label><small>All dates use Asia/Colombo time.</small></div>
                <div class="sd-admin-year-actions"><select id="sd-year" name="year">
                ${Array.from({ length: 7 }, (_, index) => currentYear - 1 + index).map(value => '<option value="' + value + '"' + (year === value ? ' selected' : '') + '>' + value + '</option>').join('')}
                </select><button class="sd-admin-secondary" type="submit">View year</button></div>
            </form></section>
            <section data-p1-view="sync" class="sd-admin-source sd-admin-sync" aria-label="Calendar synchronization">
                <div><h2>Holiday calendar synchronization</h2>
                <p>${published.status === 'saved' ? (published.source?.startsWith('https://www.googleapis.com/') ? 'Google Calendar holidays saved in the database.' : 'CBSL holidays saved in the database.') : published.status === 'verified' ? 'Using verified built-in holiday dates until your first successful sync.' : 'No holiday calendar saved for this year yet.'}</p>
                <p><strong>Primary:</strong> Google Calendar · ${process.env.GOOGLE_CALENDAR_API_KEY ? 'Configured' : 'API key not configured'}</p><p><strong>Fallback:</strong> CBSL official holiday calendar</p><a href="${e(officialCalendarUrl(year))}" target="_blank" rel="noopener">View CBSL source ↗</a>
                <dl class="sd-admin-sync-details"><div><dt>Saved holidays</dt><dd>${entries.length}</dd></div><div><dt>Last successful sync</dt><dd>${e(syncDate(published.fetchedAt))}</dd></div><div><dt>Last attempt</dt><dd>${e(attempt ? attempt.status + ' · ' + syncDate(attempt.at) : 'None')}</dd></div><div><dt>Next scheduled eligibility</dt><dd>${e(nextCheck)}</dd></div></dl>
                <p>Automatic sync checks the current and next year every 21 days during scheduled maintenance. Manual date overrides and custom ranges take priority. Ramadan start requires local confirmation.</p>
                ${holidaysTable}
                ${islamicFailed ? '<p role="alert">Islamic calendar fetch failed. Existing dates are unchanged.</p>' : islamicSuggestion ? '<p role="status">Ramadan estimate received. Missing schedule saved; existing overrides preserved. Confirm against local moon sighting.</p>' : ''}
                <p>International suggestions: ${suggestions ? e(suggestions.status) : process.env.CALENDARIFIC_API_KEY ? 'Ready for review' : 'Optional · API key not configured'}.</p></div>
                <div class="sd-admin-source-actions"><form method="POST" action="${HERE}" data-calendar-sync-form><input type="hidden" name="year" value="${year}"><input type="hidden" name="action" value="fetch-calendar"><button class="admin-button" type="submit">Fetch &amp; save holidays (auto)</button></form><form method="POST" action="${HERE}" data-calendar-sync-form><input type="hidden" name="year" value="${year}"><input type="hidden" name="action" value="fetch-google-calendar"><button class="sd-admin-secondary" type="submit"${process.env.GOOGLE_CALENDAR_API_KEY ? '' : ' disabled'}>Fetch Google Calendar</button></form><form method="POST" action="${HERE}" data-calendar-sync-form><input type="hidden" name="year" value="${year}"><input type="hidden" name="action" value="fetch-islamic-calendar"><button type="submit" class="sd-admin-secondary">Fetch Islamic Calendar</button></form><a class="sd-admin-secondary" href="${HERE}?year=${year}&amp;suggestions=1">Review international dates</a></div>
            </section>
            <form method="POST" action="${HERE}" class="sd-admin-form" id="sd-admin-form" data-p1-form="calendar themes"><input type="hidden" name="action" value="save"><input type="hidden" name="year" value="${year}"><input type="hidden" name="avurudu_effects_present" value="1">
                <section data-p1-view="themes" class="sd-admin-preview" aria-labelledby="sd-admin-preview-title">
                    <div class="sd-admin-preview-top">
                        <div class="sd-admin-preview-copy">
                            <p class="sd-admin-preview-kicker">Sinhala &amp; Tamil New Year</p>
                            <h2 id="sd-admin-preview-title">Avurudu theme</h2>
                            <p>${e(dateLabel(avuruduDate))} · ${e(avuruduStatus)} · ${enabledAvurudu.size} of ${AVURUDU_EFFECTS.length} decorations enabled</p>
                            <p>Preview the actual homepage in your Admin session. Previewing does not change calendar dates or activate the theme for visitors.</p>
                        </div>
                        <div class="sd-admin-preview-actions">
                            <a class="admin-button sd-admin-preview-trigger" href="/?ullmsThemePreview=sinhala-tamil-new-year" target="_blank" rel="noopener">Preview Avurudu on live site <span aria-hidden="true">↗</span></a>
                            <a class="sd-admin-secondary" href="/?ullmsThemePreview=sinhala-tamil-new-year&amp;ullmsPreviewAll=1" target="_blank" rel="noopener">Preview all decorations <span aria-hidden="true">↗</span></a>
                        </div>
                    </div>
                    <div class="sd-admin-effects-heading"><h3>Decorations</h3><span>Save changes before opening the saved preview.</span></div>
                    <div class="sd-admin-effect-grid">${effectRows}</div>
                </section>
                <section data-p1-view="calendar" class="sd-admin-calendar" aria-labelledby="sd-calendar-title">
                    <div class="sd-admin-events-heading"><div><h2 id="sd-calendar-title">Celebration calendar</h2><p>Occasions are ordered by date for ${year}, from January to December. Unconfirmed dates appear last.</p></div><span>${SPECIAL_DAYS.length} occasions</span></div>
                    <div class="sd-admin-filters">
                        <div><label for="sd-search">Search occasions</label><input id="sd-search" type="search" placeholder="Search by name" autocomplete="off"></div>
                        <div><label for="sd-filter">Filter by status</label><select id="sd-filter"><option value="all">All occasions</option><option value="active">Active now</option><option value="scheduled">Upcoming</option><option value="completed">Completed</option><option value="draft">Unsaved changes</option><option value="missing">Needs a date</option><option value="disabled">Disabled</option></select></div>
                    </div>
                    <div class="p3-controls"><button type="button" class="sd-admin-secondary" id="sd-calendar-toggle" aria-pressed="false" aria-controls="sd-months">Month overview</button><span>Preview themes using each occasion’s preview link.</span></div>
                    <div id="sd-months" class="p3-month-grid" hidden aria-label="Filter by occasion start month">${Array.from({length:12}, (_,index) => `<button type="button" class="sd-admin-secondary" data-sd-month="${String(index+1).padStart(2,'0')}" aria-pressed="false">${new Date(Date.UTC(year,index,1)).toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'})} <span data-month-count></span></button>`).join('')}<button type="button" class="sd-admin-secondary" data-sd-month="undated" aria-pressed="false">Undated <span data-month-count></span></button><button type="button" class="sd-admin-secondary" data-sd-month="all" aria-pressed="true">All months</button></div>
                    <div class="sd-admin-list-head" aria-hidden="true"><span>Occasion</span><span>Calendar date</span><span>Status</span><span>Enable</span></div>
                    <div class="sd-admin-event-list">${eventRows}</div>
                    <p id="sd-results" class="sd-admin-results" role="status">${SPECIAL_DAYS.length} occasions shown</p>
                </section>
                <footer class="sd-admin-footer"><p id="sd-save-status" role="status">Changes take effect on configured dates. Personal birthday greetings remain separate.</p><button class="admin-button" type="submit">Save special-day settings</button></footer>
            </form></div>
        </main></body></html>`;
        return res.send(body);
    } catch (error) {
        console.error('Special-day settings page failed:', error);
        return res.status(503).send(adminErrorPage({ active: 'special-days', requestId: req.id, message: 'Special-day settings are unavailable right now.' }));
    }
}
