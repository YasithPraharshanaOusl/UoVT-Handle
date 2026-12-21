import { escapeHtml as e } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { SPECIAL_DAYS, AVURUDU_EFFECTS, avuruduEnabledEffects, normalizeSpecialDaySchedule, colomboDateString, specialDayDateForYear, getSpecialDaysForDate } from '../../../lib/special-day-effects.js';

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
            if (String(req.body?.action || '') !== 'save') return res.status(400).send('Unsupported special-day settings action.');
            const settings = await store.getSystemSettings();
            const schedule = normalizeSpecialDaySchedule(settings.specialDaySchedule);
            const yearDates = { ...(schedule[String(year)] || {}) };
            const enabled = new Set((Array.isArray(req.body?.enabled)
                ? req.body.enabled : req.body?.enabled == null ? [] : [req.body.enabled])
                .filter(value => typeof value === 'string'));
            for (const event of SPECIAL_DAYS) {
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
        const activeToday = getSpecialDaysForDate(schedule, today);
        const activeIds = new Set(activeToday.map(event => event.id));
        const enabledAvurudu = new Set(avuruduEnabledEffects(schedule));
        const activeForYear = year === currentYear ? activeIds : new Set();
        const effectiveDates = new Map(SPECIAL_DAYS.map(event => [event.id, specialDayDateForYear(event, year, schedule)]));
        const enabledCount = SPECIAL_DAYS.length - disabled.size;
        const missingCount = SPECIAL_DAYS.filter(event => !disabled.has(event.id) && !effectiveDates.get(event.id)).length;
        const readyCount = enabledCount - missingCount;
        const avuruduDate = effectiveDates.get('sinhala-tamil-new-year');
        const avuruduStatus = disabled.has('sinhala-tamil-new-year') ? 'Disabled'
            : activeForYear.has('sinhala-tamil-new-year') ? 'Active today' : 'Scheduled';
        const dateLabel = value => value ? new Intl.DateTimeFormat('en-GB', {
            day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
        }).format(new Date(value + 'T00:00:00Z')) : 'Not configured';

        const effectRows = AVURUDU_EFFECTS.map(effect => `
            <label class="sd-admin-effect">
                <input type="checkbox" name="avurudu_effect" value="${e(effect.id)}"${enabledAvurudu.has(effect.id) ? ' checked' : ''}>
                <span class="sd-admin-switch" aria-hidden="true"></span>
                <span><strong>${e(effect.label)}</strong><small>${e(effect.description)}</small></span>
            </label>`).join('');
        const eventRows = SPECIAL_DAYS.map(event => {
            const savedDate = schedule[String(year)]?.[event.id] || '';
            const effectiveDate = effectiveDates.get(event.id);
            const fixedDate = event.monthDay ? String(year) + '-' + event.monthDay : '';
            const variable = !fixedDate;
            const isDisabled = disabled.has(event.id);
            const state = isDisabled ? 'disabled' : activeForYear.has(event.id) ? 'active' : !effectiveDate ? 'missing' : 'scheduled';
            const status = { disabled: 'Disabled', active: 'Active today', missing: 'Needs a date', scheduled: 'Scheduled' }[state];
            const hint = variable
                ? event.dateNote || 'Enter the locally observed date for this year.'
                : 'Default: ' + dateLabel(fixedDate) + '. Leave blank to use the default.';
            return `<article class="sd-admin-event" data-sd-event data-name="${e(event.label.toLowerCase())}" data-fixed-date="${e(fixedDate)}" data-original-date="${e(savedDate)}" data-active-today="${activeForYear.has(event.id) ? '1' : '0'}" data-state="${state}">
                <div class="sd-admin-event-main">
                    <span class="sd-admin-event-icon" aria-hidden="true">${e(event.icon)}</span>
                    <div class="sd-admin-event-name"><strong>${e(event.label)}</strong><small>${variable ? 'Observed date' : 'Annual default'} · ${event.durationDays || 1} ${event.durationDays === 1 ? 'day' : 'days'}</small><a class="sd-admin-event-preview" href="/?ullmsThemePreview=${e(event.id)}" target="_blank" rel="noopener" aria-label="Preview ${e(event.label)} theme">Preview theme ↗</a></div>
                </div>
                <div class="sd-admin-date">
                    <label for="date-${e(event.id)}">Date override for ${year}</label>
                    <input id="date-${e(event.id)}" type="date" name="date_${e(event.id)}" value="${e(savedDate)}" min="${year}-01-01" max="${year}-12-31" aria-describedby="hint-${e(event.id)}">
                    <small id="hint-${e(event.id)}">${e(hint)}</small>
                </div>
                <div class="sd-admin-state">
                    <span class="sd-admin-status" data-sd-status>${status}</span>
                    <small data-sd-effective>${e(dateLabel(effectiveDate))}</small>
                </div>
                <label class="sd-admin-toggle">
                    <input type="checkbox" name="enabled" value="${e(event.id)}"${isDisabled ? '' : ' checked'} aria-label="Enable ${e(event.label)}">
                    <span class="sd-admin-switch" aria-hidden="true"></span><span class="sd-admin-toggle-label">Enabled</span>
                </label>
            </article>`;
        }).join('');

        const body = `<!doctype html><html lang="en"><head>${adminHead('Special-day effects')}<link href="/css/management-workspace.css" rel="stylesheet"><link href="/css/special-day-admin.css" rel="stylesheet"><script src="/js/special-day-admin.js" defer></script></head><body>
        ${adminTopbar('special-days')}
        <main id="admin-main" tabindex="-1" class="admin-container mgmt-page sd-admin-page">
            <header class="mgmt-page-head sd-admin-heading"><div><h1>Special-day effects</h1><p>Manage seasonal themes, annual observances and live previews for ULLMS.</p></div><span class="sd-admin-year-chip">${year}</span></header>
            ${req.query?.saved === '1' ? '<p class="admin-alert success" role="status">Special-day settings saved successfully.</p>' : ''}
            <section class="sd-admin-stats" aria-label="Saved calendar summary">
                <article><span>Enabled occasions</span><strong>${enabledCount}<small> / ${SPECIAL_DAYS.length}</small></strong><p>Across all years</p></article>
                <article><span>Scheduled in ${year}</span><strong>${readyCount}</strong><p>Enabled with a valid date</p></article>
                <article class="sd-admin-stat-warning"><span>Dates to configure</span><strong>${missingCount}</strong><p>Enabled occasions in ${year}</p></article>
                <article><span>Active today</span><strong>${activeToday.length}</strong><p>${e(activeToday.length ? activeToday.map(event => event.label).join(', ') : 'No active occasions')}</p></article>
            </section>
            <form method="GET" action="${HERE}" class="sd-admin-year-form">
                <div><label for="sd-year">Calendar year</label><small>All dates use Asia/Colombo time.</small></div>
                <div class="sd-admin-year-actions"><select id="sd-year" name="year">
                ${Array.from({ length: 7 }, (_, index) => currentYear - 1 + index).map(value => '<option value="' + value + '"' + (year === value ? ' selected' : '') + '>' + value + '</option>').join('')}
                </select><button class="sd-admin-secondary" type="submit">View year</button></div>
            </form>
            <form method="POST" action="${HERE}" class="sd-admin-form" id="sd-admin-form"><input type="hidden" name="action" value="save"><input type="hidden" name="year" value="${year}"><input type="hidden" name="avurudu_effects_present" value="1">
                <section class="sd-admin-preview" aria-labelledby="sd-admin-preview-title">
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
                <section class="sd-admin-calendar" aria-labelledby="sd-calendar-title">
                    <div class="sd-admin-events-heading"><div><h2 id="sd-calendar-title">Celebration calendar</h2><p>Enable occasions globally, preview any theme privately, and update observed dates for ${year}.</p></div><span>${SPECIAL_DAYS.length} occasions</span></div>
                    <div class="sd-admin-filters">
                        <div><label for="sd-search">Search occasions</label><input id="sd-search" type="search" placeholder="Search by name" autocomplete="off"></div>
                        <div><label for="sd-filter">Filter by status</label><select id="sd-filter"><option value="all">All occasions</option><option value="active">Active today</option><option value="scheduled">Scheduled</option><option value="missing">Needs a date</option><option value="disabled">Disabled</option></select></div>
                    </div>
                    <div class="sd-admin-list-head" aria-hidden="true"><span>Occasion</span><span>Calendar date</span><span>Status</span><span>Enable</span></div>
                    <div class="sd-admin-event-list">${eventRows}</div>
                    <p id="sd-results" class="sd-admin-results" role="status">${SPECIAL_DAYS.length} occasions shown</p>
                </section>
                <footer class="sd-admin-footer"><p id="sd-save-status" role="status">Changes take effect on configured dates. Personal birthday greetings remain separate.</p><button class="admin-button" type="submit">Save special-day settings</button></footer>
            </form>
        </main></body></html>`;
        return res.send(body);
    } catch (error) {
        console.error('Special-day settings page failed:', error);
        return res.status(503).send(adminErrorPage({ active: 'special-days', requestId: req.id, message: 'Special-day settings are unavailable right now.' }));
    }
}
