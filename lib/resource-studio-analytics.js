import { adminHead, adminTopbar } from './admin-layout.js';
import { escapeHtml as e } from './html.js';

const PATH = '/team/resource-studio/analytics';
const ranges = [7, 28, 90];
// One snapshot for all panels. Only aggregate counts leave the database.
const engagement = `WITH bounds AS (
    SELECT (now() AT TIME ZONE 'Asia/Colombo')::date AS today
), events AS (
    SELECT resource_id, username, (clicked_at AT TIME ZONE 'Asia/Colombo')::date AS day
    FROM portal_resource_clicks, bounds
    WHERE clicked_at >= ((today - ($1::int - 1))::timestamp AT TIME ZONE 'Asia/Colombo')
      AND clicked_at <= now()
), daily AS (
    SELECT day, count(*) AS clicks FROM events GROUP BY day
), popular AS (
    SELECT resource_id, count(*) AS clicks FROM events GROUP BY resource_id
    ORDER BY clicks DESC, resource_id LIMIT 10
)
SELECT count(*) AS clicks, count(DISTINCT username) AS readers, count(DISTINCT resource_id) AS resources,
    (SELECT json_agg(json_build_object('day', today - n, 'clicks', coalesce(d.clicks, 0)) ORDER BY n DESC)
        FROM bounds CROSS JOIN generate_series(0, $1::int - 1) AS days(n)
        LEFT JOIN daily d ON d.day = today - n) AS series,
    (SELECT json_agg(json_build_object('id', r.id::text, 'title', r.subject_title, 'label', r.link_label,
        'category', coalesce(c.label, r.category), 'clicks', p.clicks) ORDER BY p.clicks DESC, r.id)
        FROM popular p JOIN portal_resources r ON r.id = p.resource_id
        LEFT JOIN portal_resource_categories c ON c.slug = r.category) AS leaders
FROM events`;

function dashboard(days, { clicks, readers, resources, series, leaders }) {
    const peak = Math.max(1, ...series.map(row => Number(row.clicks)));
    const cards = [['Link clicks', clicks], ['Distinct accounts', readers], ['Resources opened', resources]];
    const day = row => `${e(row.day)} · ${Number(row.clicks)} clicks`;
    return `<section class="rs-grid rs-totals" aria-label="Usage totals">${cards.map(([label, value]) =>
        `<div class="rs-card"><span>${label}</span><strong>${Number(value).toLocaleString('en')}</strong></div>`).join('')}</section>
        <section class="rs-card rs-trend"><div class="rs-hero"><h2>Daily clicks</h2>
        <a class="admin-secondary-button" href="${PATH}?days=${days}&amp;format=csv">Export daily CSV</a></div>
        <div class="rs-bars" aria-hidden="true">${series.map(row => `<svg viewBox="0 0 10 100" preserveAspectRatio="none"><title lang="en">${day(row)}</title><rect x="0" y="0" width="10" height="${100 * Number(row.clicks) / peak}" transform="translate(0,100) scale(1,-1)"/></svg>`).join('')}</div>
        <div class="rs-hero"><small>${e(series[0].day)}</small><small>Peak ${Number(clicks) ? peak : 0}</small><small>${e(series.at(-1).day)}</small></div>
        <details><summary>Daily values</summary><ul>${series.map(row => `<li>${day(row)}</li>`).join('')}</ul></details></section>
        <section class="rs-card rs-leaders"><h2>Most opened resources</h2>${leaders?.length ? leaders.map((item, index) =>
        `<a href="/team/resource-studio/access?resource=${e(item.id)}"><span>${index + 1}</span><span>${e(item.title)} · ${e(item.label)}<small>${e(item.category)} · #${e(item.id)}</small></span><strong>${Number(item.clicks)} clicks</strong></a>`).join('') : '<p>No link clicks in this period.</p>'}</section>`;
}

export async function analyticsPage(store, query = {}) {
    const days = ranges.find(n => String(n) === query.days) || 28;
    let panel;
    try {
        await store.initialize();
        const { rows: [data] } = await store.getPool().query(engagement, [days]);
        if (query.format === 'csv') {
            return { csv: ['date_colombo,clicks', ...data.series.map(row => `${row.day},${Number(row.clicks)}`)].join('\r\n') + '\r\n' };
        }
        panel = dashboard(days, data);
    } catch (error) {
        console.error('Resource analytics unavailable', error.code);
        panel = '<p role="status">Click data is unavailable. Try again later.</p>';
    }
    return { html: `<!doctype html><html lang="en"><head>${adminHead('Resource analytics')}</head><body>${adminTopbar('dashboard')}
        <main id="admin-main" tabindex="-1" class="admin-container rs-overview"><header class="rs-hero">
        <div><h1>Analytics</h1><p>Resource link activity through today, Sri Lanka time.</p></div>
        <nav class="rs-actions" aria-label="Time range">${ranges.map(n => `<a class="admin-secondary-button" href="${PATH}?days=${n}"${days === n ? ' aria-current="page"' : ''}>${n} days</a>`).join('')}</nav></header>
        ${panel}</main></body></html>` };
}
