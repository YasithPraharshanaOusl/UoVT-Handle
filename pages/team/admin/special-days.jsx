import { escapeHtml as e } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { SPECIAL_DAYS, normalizeSpecialDaySchedule, colomboDateString, specialDayDateForYear } from '../../../lib/special-day-effects.js';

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
        const currentYear = Number(colomboDateString().slice(0, 4));
        const yearValue = req.method === 'POST' ? req.body?.year : req.query?.year;
        const year = /^20\d{2}$/.test(String(yearValue || '')) ? Number(yearValue) : currentYear;
        if (year < currentYear - 1 || year > currentYear + 5) return res.status(400).send('Choose a year from the current year to five years ahead.');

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
            if (Object.keys(yearDates).length) nextSchedule[String(year)] = yearDates;
            else delete nextSchedule[String(year)];
            await store.updateSystemSettings({ specialDaySchedule: nextSchedule }, actor);
            await store.recordSecurityEvent({
                eventType: 'special_day_schedule_updated',
                actor,
                detail: 'Admin updated the public special-day effects and calendar dates for ' + year + '.'
            });
            return res.redirect(303, HERE + '?' + new URLSearchParams({ year: String(year), saved: '1' }).toString());
        }
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');

        const settings = await store.getSystemSettings();
        const schedule = normalizeSpecialDaySchedule(settings.specialDaySchedule);
        const disabled = new Set(schedule.disabled);
        const eventRows = SPECIAL_DAYS.map(event => {
            const savedDate = schedule[String(year)]?.[event.id] || '';
            const defaultDate = specialDayDateForYear(event, year, schedule);
            const variable = !event.monthDay;
            const hint = variable
                ? (savedDate ? 'Configured for this year.' : event.dateNote || 'Enter the locally observed date for this year.')
                : 'Repeats every year by default: ' + event.monthDay + (event.durationDays > 1 ? '. Effect runs for ' + event.durationDays + ' days.' : '.') + ' Set a date only to override this year.';
            return `<article class="sd-admin-event">
                <label class="sd-admin-toggle"><input type="checkbox" name="enabled" value="${e(event.id)}"${disabled.has(event.id) ? '' : ' checked'}><span class="sd-admin-switch" aria-hidden="true"></span><span class="sd-admin-event-icon" aria-hidden="true">${e(event.icon)}</span><span class="sd-admin-event-name"><strong>${e(event.label)}</strong><small>${variable ? 'Annual observed date' : 'Repeats each year'}</small></span></label>
                <div class="sd-admin-date"><label for="date-${e(event.id)}">Date for ${year}</label><input id="date-${e(event.id)}" type="date" name="date_${e(event.id)}" value="${e(savedDate)}" min="${year}-01-01" max="${year}-12-31"><small>${e(hint)}${!variable && defaultDate ? ' Current default: ' + e(defaultDate) + '.' : ''}</small></div>
                <p class="sd-admin-message">${e(event.message)}</p>
            </article>`;
        }).join('');

        const body = `<!doctype html><html lang="en"><head>${adminHead('Special-day effects')}<link href="/css/management-workspace.css" rel="stylesheet"><link href="/css/special-day-admin.css" rel="stylesheet"></head><body>
        ${adminTopbar('special-days')}
        <main id="admin-main" tabindex="-1" class="admin-container mgmt-page sd-admin-page">
            <header class="mgmt-page-head"><div><p class="mgmt-eyebrow">PUBLIC EXPERIENCE</p><h1>Special-day effects</h1><p>Manage celebration themes shown on public and student pages. Fixed dates repeat automatically; observed lunar and religious dates need an annual update.</p></div><span class="sd-admin-year-chip">${year}</span></header>
            ${req.query?.saved ? '<p class="admin-alert success" role="status">Special-day effects and calendar dates saved.</p>' : ''}
            <section class="sd-admin-guidance"><strong>How this works</strong><p>Enable the occasions you want to celebrate. Add the actual observed date for variable-date events for the selected year. Visitors see the effect only on the configured day or date range. Personal birthday greetings remain separate.</p></section>
            <section class="sd-admin-preview" aria-labelledby="sd-admin-preview-title">
                <div class="sd-admin-preview-copy">
                    <strong id="sd-admin-preview-title">Live theme preview</strong>
                    <p>Open the real public homepage with the Sinhala &amp; Tamil New Year artwork and effects temporarily enabled for your Admin session. This does not publish the theme or change its calendar date.</p>
                </div>
                <a class="admin-button sd-admin-preview-trigger" href="/?ullmsThemePreview=sinhala-tamil-new-year" target="_blank" rel="noopener">Preview Avurudu on live site <span aria-hidden="true">↗</span></a>
            </section>
            <form method="GET" action="${HERE}" class="sd-admin-year-form"><label for="sd-year">Calendar year</label><select id="sd-year" name="year" onchange="this.form.submit()">
                ${Array.from({ length: 7 }, (_, index) => currentYear + index).map(value => '<option value="' + value + '"' + (year === value ? ' selected' : '') + '>' + value + '</option>').join('')}
            </select><span>Choose a year to update its calendar.</span></form>
            <form method="POST" action="${HERE}" class="sd-admin-form"><input type="hidden" name="action" value="save"><input type="hidden" name="year" value="${year}">
                <div class="sd-admin-events-heading"><div><h2>Celebration calendar</h2><p>Choose which effects are active and set dates that change annually.</p></div><span>${SPECIAL_DAYS.length} occasions</span></div>
                <div class="sd-admin-event-list">${eventRows}</div>
                <footer class="sd-admin-footer"><p>Changes are saved to the database and take effect on the public site. No source-code edit is required next year.</p><button class="admin-button" type="submit">Save special-day settings</button></footer>
            </form>
        </main></body></html>`;
        return res.send(body);
    } catch (error) {
        console.error('Special-day settings page failed:', error);
        return res.status(503).send(adminErrorPage({ active: 'special-days', requestId: req.id, message: 'Special-day settings are unavailable right now.' }));
    }
}
