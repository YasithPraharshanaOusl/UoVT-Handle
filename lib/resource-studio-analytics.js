import { adminHead, adminTopbar } from './admin-layout.js';
import { icon } from './admin-ui.js';
import { renderCategoryIcon } from './category-icons.js';
import { periodLabel } from './library-period.js';
import { studioPlatformIcon } from './admin-links-page.js';
import { escapeHtml as e } from './html.js';

const PATH = '/team/resource-studio/analytics';
const LIBRARY = '/team/resource-studio/library';
const REPORTS = '/team/resource-studio/reports';
const DAY_MS = 24 * 60 * 60 * 1000;
const PRESETS = [7, 28, 90, 365];
const PLATFORM_LABELS = Object.freeze({ yt: 'YouTube', drive: 'Google Drive', telegram: 'Telegram', whatsapp: 'WhatsApp', default: 'Other link' });
const METRICS = Object.freeze({
    clicks: { title: 'Resource clicks', field: 'clicks', previous: 'previous_clicks', unit: 'clicks' },
    students: { title: 'Unique students', field: 'students', previous: 'previous_students', unit: 'students' }
});

const text = value => typeof value === 'string' ? value : '';
const integer = value => Math.max(0, Number(value) || 0);
const formatted = value => integer(value).toLocaleString('en');
const id = value => /^[1-9]\d{0,17}$/.test(String(value ?? '')) ? String(value) : '';

function localDate(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(now);
    const part = name => parts.find(item => item.type === name)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
}

function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function shiftDate(value, days) {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function dayDistance(start, end) {
    return (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY_MS;
}

function colomboMidnight(value) {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day) - 330 * 60 * 1000);
}

export function readAnalyticsDateRange(query = {}, now = new Date()) {
    const today = localDate(now);
    const requestedDays = text(query.days);
    let startDate;
    let endDate;
    let days;
    let error = '';

    if (requestedDays === 'custom') {
        startDate = text(query.start);
        endDate = text(query.end);
        if (!validDate(startDate) || !validDate(endDate) || startDate > endDate || endDate > today) {
            error = 'Choose a valid custom date range ending today or earlier.';
        } else {
            days = dayDistance(startDate, endDate) + 1;
            if (days > 365) error = 'Custom date ranges are limited to 365 days.';
        }
    } else {
        days = PRESETS.includes(Number(requestedDays)) ? Number(requestedDays) : 28;
        endDate = today;
        startDate = shiftDate(today, -(days - 1));
    }

    if (error) {
        days = 28;
        endDate = today;
        startDate = shiftDate(today, -27);
    }
    const previousStartDate = shiftDate(startDate, -days);
    return {
        days,
        startDate,
        endDate,
        previousStartDate,
        start: colomboMidnight(startDate),
        end: colomboMidnight(shiftDate(endDate, 1)),
        previousStart: colomboMidnight(previousStartDate),
        preset: requestedDays === 'custom' ? 'custom' : String(days),
        error
    };
}

function queryValues(value) {
    return Array.isArray(value) ? value.filter(item => typeof item === 'string') : typeof value === 'string' ? [value] : [];
}

function normalizeSelections(query, catalog) {
    const universityById = new Map(catalog.universities.map(item => [String(item.id), item]));
    const facultyById = new Map(catalog.faculties.map(item => [String(item.id), item]));
    const departmentById = new Map(catalog.departments.map(item => [String(item.id), item]));
    const degreeById = new Map(catalog.degrees.map(item => [String(item.id), item]));
    let universities = [...new Set(queryValues(query.university).map(id).filter(value => value && universityById.has(value)))].slice(0, 20);
    let faculty = id(text(query.faculty));
    let department = id(text(query.department));
    let degree = id(text(query.degree));
    let changed = queryValues(query.university).length !== universities.length;

    const impliedUniversity = value => {
        const universityId = String(value?.university_id ?? '');
        if (!universityId || !universityById.has(universityId)) return false;
        if (universities.length && !universities.includes(universityId)) return false;
        if (!universities.length) universities = [universityId];
        return true;
    };

    if (faculty && (!facultyById.has(faculty) || !impliedUniversity(facultyById.get(faculty)))) {
        faculty = '';
        changed = true;
    }
    if (department) {
        const item = departmentById.get(department);
        const parentFaculty = String(item?.faculty_id ?? '');
        if (!item || (faculty && faculty !== parentFaculty) || !impliedUniversity(item)) {
            department = '';
            degree = '';
            changed = true;
        } else if (!faculty) faculty = parentFaculty;
    }
    if (degree) {
        const item = degreeById.get(degree);
        const parentDepartment = String(item?.department_id ?? '');
        const parent = departmentById.get(parentDepartment);
        if (!item || !parent || (department && department !== parentDepartment)
            || (faculty && faculty !== String(parent.faculty_id)) || !impliedUniversity(parent)) {
            degree = '';
            changed = true;
        } else {
            if (!department) department = parentDepartment;
            if (!faculty) faculty = String(parent.faculty_id);
        }
    }

    const allowedPlatforms = new Set(catalog.platforms);
    const platform = allowedPlatforms.has(text(query.platform)) ? text(query.platform) : '';
    const allowedCategories = new Set(catalog.categories.map(item => String(item.slug)));
    const category = allowedCategories.has(text(query.category)) ? text(query.category) : '';
    const wantedSemester = text(query.semester);
    const semester = wantedSemester === '' || catalog.semesters.includes(Number(wantedSemester)) ? wantedSemester : '';
    const allowedSorts = new Set(['clicks', 'likes', 'students']);
    const sort = allowedSorts.has(text(query.sort)) ? text(query.sort) : 'clicks';
    const aggregation = ['daily', 'weekly', 'monthly'].includes(text(query.aggregation)) ? text(query.aggregation) : 'daily';
    const metric = Object.hasOwn(METRICS, text(query.metric)) ? text(query.metric) : 'clicks';

    if ((query.platform && !platform) || (query.category && !category) || (query.semester && !semester)) changed = true;
    return {
        changed,
        state: { universities, faculty, department, degree, semester, category, platform, sort, aggregation, metric },
        filters: {
            universityIds: universities,
            facultyId: faculty,
            departmentId: department,
            degreeId: degree,
            semester,
            category,
            platform
        }
    };
}

function periodCountLabel(row, termLabel) {
    if (row.semester !== null && row.semester !== undefined && row.semester !== '') return periodLabel(row.semester, termLabel);
    if (row.study_year !== null && row.study_year !== undefined && row.study_year !== '') return `Year ${Number(row.study_year)}`;
    return 'Whole programme';
}

function shortDate(value, options = {}) {
    const date = new Date(`${value}T00:00:00Z`);
    return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(date);
}

function monthOffset(value, start) {
    const [year, month] = value.slice(0, 7).split('-').map(Number);
    const [startYear, startMonth] = start.slice(0, 7).split('-').map(Number);
    return (year - startYear) * 12 + month - startMonth;
}

function dateKey(value) {
    const raw = String(value ?? '');
    if (/^\d{1,16}$/.test(raw)) return new Date(Number(raw) * DAY_MS).toISOString().slice(0, 10);
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    return raw.slice(0, 10);
}

function bucketIndex(value, start, granularity) {
    if (granularity === 'monthly') return monthOffset(value, start);
    const offset = dayDistance(start, value);
    return Math.max(0, Math.floor(offset / (granularity === 'weekly' ? 7 : 1)));
}

function bucketCount(start, end, granularity) {
    if (granularity === 'monthly') return monthOffset(end, start) + 1;
    const days = dayDistance(start, end) + 1;
    return Math.ceil(days / (granularity === 'weekly' ? 7 : 1));
}

function aggregateActivity(data, range, granularity, metric = 'clicks') {
    const currentCount = bucketCount(range.startDate, range.endDate, granularity);
    const previousCount = bucketCount(range.previousStartDate, shiftDate(range.startDate, -1), granularity);
    const count = Math.max(currentCount, previousCount);
    const buckets = Array.from({ length: count }, (_, index) => ({
        index,
        current: 0,
        previous: 0,
        currentClicks: 0,
        previousClicks: 0,
        currentStudents: 0,
        previousStudents: 0
    }));
    for (const row of data.series || []) {
        const day = dateKey(row.day);
        if (day >= range.startDate && day <= range.endDate) {
            const index = bucketIndex(day, range.startDate, granularity);
            if (buckets[index]) {
                buckets[index].currentClicks += integer(row.clicks);
                buckets[index].currentStudents += integer(row.students);
            }
        } else if (day >= range.previousStartDate && day < range.startDate) {
            const index = bucketIndex(day, range.previousStartDate, granularity);
            if (buckets[index]) {
                buckets[index].previousClicks += integer(row.previous_clicks);
                buckets[index].previousStudents += integer(row.previous_students);
            }
        }
    }
    for (const bucket of buckets) {
        bucket.current = metric === 'students' ? bucket.currentStudents : bucket.currentClicks;
        bucket.previous = metric === 'students' ? bucket.previousStudents : bucket.previousClicks;
        if (granularity === 'monthly') {
            if (bucket.index >= currentCount) {
                bucket.label = `Prior period ${bucket.index + 1}`;
                continue;
            }
            const [year, month] = range.startDate.slice(0, 7).split('-').map(Number);
            const date = new Date(Date.UTC(year, month - 1 + bucket.index, 1));
            bucket.label = shortDate(date.toISOString().slice(0, 10), { month: 'short', year: '2-digit' });
        } else {
            const first = shiftDate(range.startDate, bucket.index * (granularity === 'weekly' ? 7 : 1));
            const last = shiftDate(first, Math.min(granularity === 'weekly' ? 6 : 0, dayDistance(first, range.endDate)));
            bucket.label = granularity === 'weekly'
                ? `${shortDate(first, { day: 'numeric', month: 'short' })}–${shortDate(last, { day: 'numeric', month: 'short' })}`
                : shortDate(first, { day: 'numeric', month: 'short' });
        }
    }
    return buckets;
}

function aggregateResourceSeries(rows, range, granularity) {
    const count = Math.max(
        bucketCount(range.startDate, range.endDate, granularity),
        bucketCount(range.previousStartDate, shiftDate(range.startDate, -1), granularity)
    );
    const buckets = Array.from({ length: count }, () => ({ value: 0, previous: 0 }));
    for (const row of rows || []) {
        const day = dateKey(row.day);
        const current = day >= range.startDate && day <= range.endDate;
        const previous = day >= range.previousStartDate && day < range.startDate;
        const start = current ? range.startDate : range.previousStartDate;
        const index = bucketIndex(day, start, granularity);
        if (buckets[index]) buckets[index][current ? 'value' : 'previous'] += integer(current ? row.added : row.previous_added);
        if (!current && !previous) continue;
    }
    return buckets.map((bucket, index) => ({ ...bucket, index }));
}

function sparkline(values, label) {
    if (!values.length) return '<span class="rs-analytics-spark-note">No period history</span>';
    const max = Math.max(1, ...values);
    const points = values.map((value, index) => {
        const x = values.length < 2 ? 50 : index * 100 / (values.length - 1);
        const y = 27 - (integer(value) / max) * 23;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    return `<svg class="rs-analytics-spark" viewBox="0 0 100 30" role="img" aria-label="${e(label)}"><polyline points="${points}"/></svg>`;
}

function delta(currentValue, previousValue, noun, { showPercent = true } = {}) {
    const current = integer(currentValue);
    const previous = integer(previousValue);
    if (!previous && !current) return { text: `No ${noun} in either period`, className: 'is-flat' };
    if (!previous) return { text: `New ${noun} · no prior activity`, className: 'is-up' };
    const change = ((current - previous) / previous) * 100;
    const sign = change > 0 ? '+' : '';
    return {
        text: `${formatted(current)} vs ${formatted(previous)} previously${showPercent ? ` · ${sign}${change.toFixed(1)}%` : ''}`,
        className: change > 0 ? 'is-up' : change < 0 ? 'is-down' : 'is-flat'
    };
}

function metricCard({ title, value, note, change, graphic, glyph, tooltip }) {
    return `<article class="rs-card rs-analytics-kpi">
        <div class="rs-analytics-kpi-head"><span class="rs-analytics-kpi-icon" aria-hidden="true">${glyph}</span>
            <h2>${e(title)}</h2><button class="rs-analytics-tip" type="button" aria-label="${e(title)} details" title="${e(tooltip)}">${icon('activity', 15)}</button></div>
        <strong class="rs-analytics-kpi-value">${formatted(value)}</strong>
        <span class="rs-analytics-kpi-note">${e(note)}</span>
        ${change ? `<span class="rs-analytics-change ${change.className}">${e(change.text)}</span>` : '<span class="rs-analytics-change is-flat">Historical comparison unavailable</span>'}
        <div class="rs-analytics-kpi-spark">${graphic}</div>
    </article>`;
}

function metricCards(data, range, buckets, aggregation) {
    const metrics = data.metrics || {};
    const resourceBuckets = aggregateResourceSeries(data.resourceSeries, range, aggregation);
    const clickSpark = sparkline(buckets.map(item => item.currentClicks), 'Click totals over the selected period');
    const studentSpark = sparkline(buckets.map(item => item.currentStudents), 'Unique students over the selected period');
    const resourceSpark = sparkline(resourceBuckets.map(item => item.value), 'Currently active resources created during the selected period');
    const resourceChange = delta(metrics.added_resources, metrics.previous_added_resources, 'active resources added');
    return `<section class="rs-analytics-kpis" aria-label="Key metrics">
        ${metricCard({ title: 'Total clicks', value: metrics.clicks, note: 'Valid resource click events', change: delta(metrics.clicks, metrics.previous_clicks, 'clicks'), graphic: clickSpark, glyph: icon('activity', 18), tooltip: 'Counts valid recorded clicks on active student resources within the selected dates.' })}
        ${metricCard({ title: 'Unique students', value: metrics.students, note: 'Distinct signed-in identities', change: delta(metrics.students, metrics.previous_students, 'students'), graphic: studentSpark, glyph: icon('users', 18), tooltip: 'Distinct non-null student usernames with at least one resource click in the selected period. No usernames are shown.' })}
        ${metricCard({ title: 'Total likes', value: metrics.likes, note: 'Current helpful votes on matching resources', change: null, graphic: '<span class="rs-analytics-spark-note">Current snapshot</span>', glyph: icon('check', 18), tooltip: 'Counts current helpful votes. The database stores one current vote per student and resource, not a history of past like events.' })}
        ${metricCard({ title: 'Total resources', value: metrics.resources, note: 'Active student resources now', change: { ...resourceChange, text: `Active additions: ${resourceChange.text}` }, graphic: resourceSpark, glyph: icon('folder', 18), tooltip: 'Current active resource inventory. The comparison is active resources created in this range versus the previous equal-length range; historical inventory snapshots are not stored.' })}
    </section>`;
}

function pathFor(values, max, width, height, padding) {
    if (!values.length) return '';
    const innerWidth = width - padding * 2;
    const innerHeight = height - padding * 2;
    return values.map((value, index) => {
        const x = padding + (values.length === 1 ? innerWidth / 2 : index * innerWidth / (values.length - 1));
        const y = height - padding - integer(value) / max * innerHeight;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
}

function chart(range, state, buckets) {
    const metric = METRICS[state.metric];
    const values = buckets.map(item => item.current);
    const previous = buckets.map(item => item.previous);
    const max = Math.max(1, ...values, ...previous);
    const width = 760, height = 220, padding = 22;
    const ticks = [0, .25, .5, .75, 1].map(fraction => Math.round(max * fraction));
    const grid = ticks.map((value, index) => {
        const y = height - padding - index * (height - padding * 2) / 4;
        return `<line x1="${padding}" y1="${y}" x2="${width - padding}" y2="${y}" class="rs-analytics-gridline"/>
            <text x="0" y="${y + 4}" class="rs-analytics-axis-label">${formatted(value)}</text>`;
    }).join('');
    const xLabels = buckets.length
        ? [...new Set([0, Math.floor((buckets.length - 1) / 2), buckets.length - 1])].map(index => {
            const x = padding + (buckets.length === 1 ? (width - padding * 2) / 2 : index * (width - padding * 2) / (buckets.length - 1));
            return `<text x="${x}" y="${height - 2}" text-anchor="${index === 0 ? 'start' : index === buckets.length - 1 ? 'end' : 'middle'}" class="rs-analytics-axis-label">${e(buckets[index].label)}</text>`;
        }).join('') : '';
    const points = buckets.map((point, index) => {
        const x = padding + (buckets.length === 1 ? (width - padding * 2) / 2 : index * (width - padding * 2) / (buckets.length - 1));
        const currentY = height - padding - integer(point.current) / max * (height - padding * 2);
        const previousY = height - padding - integer(point.previous) / max * (height - padding * 2);
        const currentLabel = `${point.label} · Current ${formatted(point.current)} ${metric.unit}`;
        const previousLabel = `${point.label} · Previous ${formatted(point.previous)} ${metric.unit}`;
        return `<circle cx="${x}" cy="${currentY}" r="3" class="rs-analytics-current-dot" role="img" aria-label="${e(currentLabel)}" title="${e(currentLabel)}"></circle>
            <circle cx="${x}" cy="${previousY}" r="2.5" class="rs-analytics-previous-dot" role="img" aria-label="${e(previousLabel)}" title="${e(previousLabel)}"></circle>`;
    }).join('');
    const tableRows = buckets.map(point => `<tr><th scope="row">${e(point.label)}</th><td>${formatted(point.current)}</td><td>${formatted(point.previous)}</td></tr>`).join('');
    const desc = `${metric.title} per ${state.aggregation === 'daily' ? 'day' : state.aggregation === 'weekly' ? 'week' : 'month'} from ${range.startDate} through ${range.endDate}, compared with the previous ${range.days} days.`;
    return `<section class="rs-card rs-analytics-panel rs-analytics-activity">
        <header class="rs-analytics-panel-head"><div><p class="rs-analytics-eyebrow">Activity</p><h2>${e(metric.title)} over time</h2><p>Current period compared with the previous ${range.days} days.</p></div>
            <div class="rs-analytics-legend" aria-label="Chart legend"><span><i class="is-current" aria-hidden="true"></i>Current</span><span><i class="is-previous" aria-hidden="true"></i>Previous</span></div></header>
        ${buckets.every(item => !item.current && !item.previous) ? '<p class="rs-analytics-empty-note">No activity was recorded in either period.</p>' : ''}
        <svg class="rs-analytics-chart" viewBox="0 0 760 220" role="img" aria-label="${e(desc)}" aria-describedby="rs-analytics-chart-desc">
            <desc id="rs-analytics-chart-desc">${e(desc)} Exact values are available in the table below.</desc>
            ${grid}
            <polyline points="${pathFor(previous, max, width, height, padding)}" class="rs-analytics-line is-previous"/>
            <polyline points="${pathFor(values, max, width, height, padding)}" class="rs-analytics-line is-current"/>
            ${points}${xLabels}
        </svg>
        <details class="rs-analytics-data-table"><summary>View exact values</summary><div class="rs-analytics-table-scroll"><table><thead><tr><th scope="col">Period</th><th scope="col">Current ${e(metric.unit)}</th><th scope="col">Previous ${e(metric.unit)}</th></tr></thead><tbody>${tableRows}</tbody></table></div></details>
    </section>`;
}

function categoryPanel(categories) {
    const total = categories.reduce((sum, item) => sum + integer(item.resources), 0);
    const circumference = 276.46;
    let offset = 0;
    const segments = categories.map((item, index) => {
        const count = integer(item.resources);
        const length = total ? circumference * count / total : 0;
        const segmentLabel = `${item.label}: ${formatted(count)} resources`;
        const segment = `<circle class="rs-analytics-donut-segment color-${index % 5}" cx="56" cy="56" r="44" stroke-dasharray="${length.toFixed(2)} ${(circumference - length).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" role="img" aria-label="${e(segmentLabel)}" title="${e(segmentLabel)}"></circle>`;
        offset += length;
        return segment;
    }).join('');
    const legend = categories.map(item => {
        const count = integer(item.resources);
        const percent = total ? (100 * count / total).toFixed(1) : '0.0';
        const url = `${LIBRARY}?resourceCategory=${encodeURIComponent(item.value)}`;
        return `<a class="rs-analytics-category-row" href="${url}" title="Open ${e(item.label)} in the Library">
            <span class="rs-analytics-category-name"><i aria-hidden="true"></i><span>${e(item.label)}</span></span>
            <span>${formatted(count)}</span><span>${percent}%</span></a>`;
    }).join('');
    return `<section class="rs-card rs-analytics-panel rs-analytics-categories">
        <header class="rs-analytics-panel-head"><div><p class="rs-analytics-eyebrow">Library mix</p><h2>Resources by category</h2></div></header>
        ${total ? `<div class="rs-analytics-category-layout"><div class="rs-analytics-donut" role="img" aria-label="${formatted(total)} active resources across ${categories.length} categories">
            <svg viewBox="0 0 112 112" aria-hidden="true"><circle class="rs-analytics-donut-track" cx="56" cy="56" r="44"/>${segments}</svg>
            <div><strong>${formatted(total)}</strong><span>resources</span></div></div>
            <div class="rs-analytics-category-legend">${legend}</div></div>` : '<p class="rs-analytics-empty-note">No active resources match these filters.</p>'}
    </section>`;
}

function platformPanel(platforms, totalClicks) {
    const total = integer(totalClicks);
    const rows = platforms.map((item, index) => {
        const clicks = integer(item.clicks);
        const share = total ? 100 * clicks / total : 0;
        const label = PLATFORM_LABELS[item.value] || String(item.label || item.value);
        return `<div class="rs-analytics-platform-row">
            <div class="rs-analytics-platform-name">${studioPlatformIcon(item.value)}<span>${e(label)}</span></div>
            <div class="rs-analytics-platform-track" role="img" aria-label="${formatted(clicks)} clicks, ${share.toFixed(1)} percent share">
                <span style="--rs-platform-share:${share.toFixed(2)}%"></span></div>
            <strong>${formatted(clicks)}</strong><small>${share.toFixed(1)}%</small></div>`;
    }).join('');
    return `<section class="rs-card rs-analytics-panel rs-analytics-platforms">
        <header class="rs-analytics-panel-head"><div><p class="rs-analytics-eyebrow">Discovery</p><h2>Clicks by platform</h2></div></header>
        ${rows || '<p class="rs-analytics-empty-note">No platform resources match these filters.</p>'}
    </section>`;
}

function trendLabel(current, previous) {
    const result = delta(current, previous, 'clicks');
    const direction = integer(current) > integer(previous) ? 'up' : integer(current) < integer(previous) ? 'down' : 'flat';
    return `<span class="rs-analytics-trend is-${direction}" aria-label="${e(result.text)}">${direction === 'up' ? '↑' : direction === 'down' ? '↓' : '→'} <span>${e(result.text)}</span></span>`;
}

function leaderTable(leaders, categories, sort) {
    const byCategory = new Map(categories.map(item => [String(item.slug), item]));
    const rows = leaders.map((item, index) => {
        const category = byCategory.get(String(item.category)) || { icon_type: 'library', icon_value: 'folder' };
        const title = item.title || item.label || 'Untitled resource';
        return `<tr>
            <td data-label="Resource"><a class="rs-analytics-resource-link" href="${LIBRARY}?edit=${encodeURIComponent(item.id)}" title="${e(title)}">
                <span class="rs-analytics-resource-icon" aria-hidden="true">${renderCategoryIcon(category, { size: 20 })}</span>
                <span><b>${index + 1}. ${e(title)}</b><small>${e(item.label || item.category || 'Learning resource')}</small></span></a></td>
            <td data-label="Platform">${studioPlatformIcon(item.platform)}<span class="rs-analytics-mobile-value">${e(PLATFORM_LABELS[item.platform] || item.platform)}</span></td>
            <td data-label="Academic period">${e(periodCountLabel(item, 'Semester'))}</td>
            <td data-label="Clicks">${formatted(item.clicks)}</td>
            <td data-label="Likes">${formatted(item.likes)}</td>
            <td data-label="Engagement trend">${trendLabel(item.clicks, item.previous_clicks)}</td>
        </tr>`;
    }).join('');
    return `<section class="rs-card rs-analytics-panel rs-analytics-leaders">
        <header class="rs-analytics-panel-head"><div><p class="rs-analytics-eyebrow">Most engaged</p><h2>Top resources</h2><p>Top 10, ranked by ${e(sort)}. Trend compares clicks with the prior period.</p></div></header>
        ${rows ? `<div class="rs-analytics-table-scroll"><table class="rs-analytics-resource-table"><thead><tr><th scope="col">Resource</th><th scope="col">Platform</th><th scope="col">Academic period</th><th scope="col">Clicks</th><th scope="col">Likes</th><th scope="col">Engagement trend</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="rs-analytics-empty-note">No resources match these filters.</p>'}
    </section>`;
}

function needsAttention(metrics) {
    const items = [
        ['New report tickets', metrics.new_reports, `${REPORTS}?tab=new`, 'Review newly reported resource links.'],
        ['Under review', metrics.reviewing_reports, `${REPORTS}?tab=reviewing`, 'Continue reviewing reported links.'],
        ['Broken links', metrics.broken_links, `${LIBRARY}?resourceStatus=broken-only`, 'Open resources whose latest link check found a broken URL.'],
        ['Missing covers', metrics.missing_covers, `${LIBRARY}?resourceCover=pending`, 'Set or generate covers for active resources.'],
        ['Duplicate URLs', metrics.duplicates, `${LIBRARY}?resourceStatus=duplicate`, 'Review resources that share a link URL.']
    ];
    return `<section class="rs-card rs-analytics-panel rs-analytics-attention">
        <header class="rs-analytics-panel-head"><div><p class="rs-analytics-eyebrow">Operations</p><h2>Needs attention</h2></div></header>
        <ul>${items.map(([label, count, href, description]) => `<li><a href="${href}" title="${e(description)}"><span>${e(label)}</span><strong>${formatted(count)}</strong>${icon('activity', 15)}</a></li>`).join('')}</ul>
    </section>`;
}

function selectOptions(items, selected, { value = item => item.id, label = item => item.name, parent = () => '', university = () => '', faculty = () => '' } = {}) {
    return items.map(item => `<option value="${e(value(item))}"${String(value(item)) === String(selected) ? ' selected' : ''}
        data-parent="${e(parent(item))}" data-university="${e(university(item))}" data-faculty="${e(faculty(item))}"
        data-search-text="${e(label(item))}">${e(label(item))}</option>`).join('');
}

function filterForm(queryState, state, catalog, range) {
    const universities = catalog.universities.map(item => {
        const universityId = String(item.id);
        return `<label class="rs-analytics-check-option" data-search-text="${e(item.name)}">
            <input type="checkbox" name="university" value="${e(universityId)}"${state.universities.includes(universityId) ? ' checked' : ''}>
            <span>${e(item.name)}${item.active === false ? ' · inactive' : ''}</span></label>`;
    }).join('');
    const faculties = catalog.faculties.map(item => ({
        ...item,
        label: `${item.university} · ${item.name}${item.active === false ? ' · inactive' : ''}`
    }));
    const departments = catalog.departments.map(item => ({
        ...item,
        label: `${item.university} · ${item.faculty} · ${item.name}${item.active === false ? ' · inactive' : ''}`
    }));
    const degrees = catalog.degrees.map(item => {
        const department = catalog.departmentById.get(String(item.department_id));
        return {
            ...item,
            label: `${department?.university || 'University'} · ${department?.faculty || 'Faculty'} · ${department?.name || 'Department'} · ${item.name}${item.active === false ? ' · inactive' : ''}`,
            parent: String(item.department_id),
            universityId: String(department?.university_id || ''),
            facultyId: String(department?.faculty_id || '')
        };
    });
    const semesterOptions = catalog.semesters.map(value => `<option value="${value}"${String(value) === state.semester ? ' selected' : ''}>${e(periodLabel(value, 'Semester'))}</option>`).join('');
    const categoryOptions = catalog.categories.map(item => `<option value="${e(item.slug)}"${item.slug === state.category ? ' selected' : ''}>${e(item.label)}${item.active === false ? ' · inactive' : ''}</option>`).join('');
    const platformOptions = catalog.platforms.map(value => `<option value="${e(value)}"${value === state.platform ? ' selected' : ''}>${e(PLATFORM_LABELS[value] || value)}</option>`).join('');
    const sortOptions = [['clicks', 'Most clicks'], ['likes', 'Most likes'], ['students', 'Most unique students']].map(([value, label]) => `<option value="${value}"${state.sort === value ? ' selected' : ''}>${label}</option>`).join('');
    const aggregationOptions = [['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']].map(([value, label]) => `<option value="${value}"${state.aggregation === value ? ' selected' : ''}>${label}</option>`).join('');
    const metricOptions = Object.entries(METRICS).map(([value, item]) => `<option value="${value}"${state.metric === value ? ' selected' : ''}>${e(item.title)}</option>`).join('');
    const csvUrl = `${PATH}?${queryState.toString()}&format=csv`;
    return `<form class="rs-analytics-filters" method="GET" action="${PATH}">
        <div class="rs-analytics-filter-top">
            <label><span>Date range</span><select name="days" data-analytics-range>
                ${PRESETS.map(days => `<option value="${days}"${range.preset === String(days) ? ' selected' : ''}>Last ${days} days</option>`).join('')}
                <option value="custom"${range.preset === 'custom' ? ' selected' : ''}>Custom range</option>
            </select></label>
            <div class="rs-analytics-custom-range" data-custom-range${range.preset !== 'custom' ? ' hidden' : ''}>
                <label><span>From</span><input type="date" name="start" value="${e(range.startDate)}" max="${e(localDate())}"${range.preset !== 'custom' ? ' disabled' : ''}></label>
                <label><span>To</span><input type="date" name="end" value="${e(range.endDate)}" max="${e(localDate())}"${range.preset !== 'custom' ? ' disabled' : ''}></label>
            </div>
            <label><span>Chart metric</span><select name="metric">${metricOptions}</select></label>
            <label><span>Aggregation</span><select name="aggregation">${aggregationOptions}</select></label>
            <label><span>Rank resources by</span><select name="sort">${sortOptions}</select></label>
        </div>
        <details class="rs-analytics-filter-details"${selectedFilterCount(state) ? ' open' : ''}>
            <summary><span>Academic and library filters</span><span class="rs-analytics-filter-summary">${selectedFilterCount(state)} applied</span></summary>
            <div class="rs-analytics-filter-grid">
                <fieldset class="rs-analytics-universities"><legend>Universities</legend>
                    <label class="rs-analytics-search"><span class="sr-only">Search universities</span><input type="search" data-analytics-search="rs-analytics-university-list" placeholder="Search universities"></label>
                    <div class="rs-analytics-checklist" id="rs-analytics-university-list">${universities || '<p>No universities available.</p>'}</div>
                </fieldset>
                <label class="rs-analytics-searchable"><span>Faculty</span>
                    <input type="search" data-analytics-select-search="rs-analytics-faculty" placeholder="Search faculties">
                    <select id="rs-analytics-faculty" name="faculty"><option value="">All faculties</option>${selectOptions(faculties, state.faculty, { value: item => item.id, label: item => item.label, parent: item => item.university_id, university: item => item.university_id })}</select>
                </label>
                <label class="rs-analytics-searchable"><span>Department</span>
                    <input type="search" data-analytics-select-search="rs-analytics-department" placeholder="Search departments">
                    <select id="rs-analytics-department" name="department"><option value="">All departments</option>${selectOptions(departments, state.department, { value: item => item.id, label: item => item.label, parent: item => item.faculty_id, university: item => item.university_id, faculty: item => item.faculty_id })}</select>
                </label>
                <label class="rs-analytics-searchable"><span>Degree</span>
                    <input type="search" data-analytics-select-search="rs-analytics-degree" placeholder="Search degrees">
                    <select id="rs-analytics-degree" name="degree"><option value="">All degrees</option>${selectOptions(degrees, state.degree, { value: item => item.id, label: item => item.label, parent: item => item.parent, university: item => item.universityId, faculty: item => item.facultyId })}</select>
                </label>
                <label><span>Semester</span><select name="semester"><option value="">All periods</option>${semesterOptions}</select></label>
                <label><span>Category</span><select name="category"><option value="">All categories</option>${categoryOptions}</select></label>
                <label><span>Platform</span><select name="platform"><option value="">All platforms</option>${platformOptions}</select></label>
            </div>
            <p class="rs-analytics-filter-help">Academic filters include resources available to the selected group through existing access assignments and, when enabled, placements.</p>
        </details>
        <div class="rs-analytics-filter-actions"><button class="admin-button" type="submit">Apply filters</button>
            <a class="admin-secondary-button" href="${PATH}">Reset filters</a>
            <a class="admin-secondary-button rs-analytics-export" href="${csvUrl}">${icon('download', 16)} Export CSV</a></div>
    </form>`;
}

function selectedFilterCount(state) {
    return state.universities.length + Number(Boolean(state.faculty)) + Number(Boolean(state.department))
        + Number(Boolean(state.degree)) + Number(Boolean(state.semester)) + Number(Boolean(state.category)) + Number(Boolean(state.platform));
}

function selectedSummary(state, catalog) {
    const pieces = [];
    for (const value of state.universities) {
        const item = catalog.universityById.get(value);
        if (item) pieces.push(item.name);
    }
    const faculty = catalog.facultyById.get(state.faculty);
    const department = catalog.departmentById.get(state.department);
    const degree = catalog.degreeById.get(state.degree);
    if (faculty) pieces.push(faculty.name);
    if (department) pieces.push(department.name);
    if (degree) pieces.push(degree.name);
    const category = catalog.categories.find(item => item.slug === state.category);
    if (category) pieces.push(category.label);
    if (state.platform) pieces.push(PLATFORM_LABELS[state.platform] || state.platform);
    if (state.semester) pieces.push(periodLabel(state.semester, 'Semester'));
    return pieces.length ? `<div class="rs-analytics-selected-filters" aria-label="Applied filters">${pieces.map(item => `<span>${e(item)}</span>`).join('')}</div>` : '';
}

function csvCell(value) {
    const textValue = String(value ?? '');
    const safeText = typeof value === 'string' && /^\s*[=+\-@]/.test(textValue) ? `'${textValue}` : textValue;
    return `"${safeText.replaceAll('"', '""')}"`;
}

function csv(data, buckets, sortLabel) {
    const rows = [['section', 'label', 'value', 'comparison']];
    const metrics = data.metrics || {};
    rows.push(['KPI', 'Total clicks', metrics.clicks, metrics.previous_clicks]);
    rows.push(['KPI', 'Unique students', metrics.students, metrics.previous_students]);
    rows.push(['KPI', 'Current likes snapshot', metrics.likes, 'historical votes unavailable']);
    rows.push(['KPI', 'Active resources now', metrics.resources, `active additions ${metrics.added_resources} vs ${metrics.previous_added_resources}`]);
    for (const point of buckets) {
        rows.push(['Activity clicks', point.label, point.currentClicks, point.previousClicks]);
        rows.push(['Activity unique students', point.label, point.currentStudents, point.previousStudents]);
    }
    const categoryTotal = (data.categories || []).reduce((sum, item) => sum + integer(item.resources), 0);
    for (const item of data.categories || []) {
        rows.push(['Category', item.label, item.resources, `${categoryTotal ? (100 * integer(item.resources) / categoryTotal).toFixed(1) : '0.0'}%`]);
    }
    const platformTotal = integer(metrics.clicks);
    for (const item of data.platforms || []) {
        rows.push(['Platform', PLATFORM_LABELS[item.value] || item.value, item.clicks, `${platformTotal ? (100 * integer(item.clicks) / platformTotal).toFixed(1) : '0.0'}%`]);
    }
    for (const item of data.leaders || []) {
        rows.push(['Top resource', item.title || item.label, item.clicks, `likes ${item.likes}; ${item.platform}; ranked by ${sortLabel}`]);
    }
    const attention = [
        ['New report tickets', metrics.new_reports], ['Under review', metrics.reviewing_reports],
        ['Broken links', metrics.broken_links], ['Missing covers', metrics.missing_covers], ['Duplicate URLs', metrics.duplicates]
    ];
    for (const [label, value] of attention) rows.push(['Needs attention', label, value, '']);
    return rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

function catalogMaps(catalog) {
    return {
        ...catalog,
        universityById: new Map(catalog.universities.map(item => [String(item.id), item])),
        facultyById: new Map(catalog.faculties.map(item => [String(item.id), item])),
        departmentById: new Map(catalog.departments.map(item => [String(item.id), item])),
        degreeById: new Map(catalog.degrees.map(item => [String(item.id), item]))
    };
}

export async function analyticsPage(store, query = {}) {
    let panel;
    let status = 200;
    try {
        await store.initialize();
        const [universities, faculties, departments, degrees, categories, filterOptions] = await Promise.all([
            store.getUniversities(),
            store.getFaculties(),
            store.getDepartments(),
            store.getAllDegreeCourseRows(),
            store.getResourceCategories({ includeInactive: true }),
            store.getResourceStudioFilterOptions()
        ]);
        const catalog = catalogMaps({
            universities, faculties, departments, degrees, categories,
            platforms: filterOptions.platforms, semesters: filterOptions.semesters
        });
        const selection = normalizeSelections(query, catalog);
        const range = readAnalyticsDateRange(query);
        let aggregation = selection.state.aggregation;
        if (aggregation === 'monthly' && range.days < 90) aggregation = range.days >= 15 ? 'weekly' : 'daily';
        if (aggregation === 'weekly' && range.days < 15) aggregation = 'daily';
        selection.state.aggregation = aggregation;
        const data = await store.getResourceStudioAnalytics({
            filters: selection.filters, start: range.start, end: range.end, previousStart: range.previousStart, sort: selection.state.sort
        });
        const buckets = aggregateActivity(data, range, aggregation);
        const stateForUrl = new URLSearchParams();
        stateForUrl.set('days', range.preset);
        if (range.preset === 'custom') {
            stateForUrl.set('start', range.startDate);
            stateForUrl.set('end', range.endDate);
        }
        for (const university of selection.state.universities) stateForUrl.append('university', university);
        for (const [key, value] of Object.entries(selection.state)) {
            if (key !== 'universities' && value) stateForUrl.set(key, value);
        }
        if (query.format === 'csv') return { csv: csv(data, buckets, selection.state.sort) };

        const dateWarning = range.error ? `<p class="rs-analytics-alert" role="alert">${e(range.error)} Showing the last 28 days.</p>` : '';
        const filterWarning = selection.changed ? '<p class="rs-analytics-alert" role="status">One or more unavailable or incompatible filters were cleared.</p>' : '';
        const dataNote = `<p class="rs-analytics-data-note">Clicks are recorded resource opens. Unique students count distinct signed-in identities; identities are not exposed. Likes are the current helpful-vote snapshot because historical like events are not stored.</p>`;
        panel = `<header class="rs-analytics-heading"><div><p class="rs-analytics-eyebrow">Resource Studio / Insights</p><h1>Analytics</h1>
            <p>Understand how students use the learning library and where resources need attention.</p></div>
            <a class="admin-secondary-button" href="${PATH}?${stateForUrl.toString()}&amp;format=csv">${icon('download', 17)} Export CSV</a></header>
            ${dateWarning}${filterWarning}${filterForm(stateForUrl, selection.state, catalog, range)}
            ${selectedSummary(selection.state, catalog)}
            ${metricCards(data, range, buckets, aggregation)}
            <div class="rs-analytics-main-grid">${chart(range, selection.state, buckets)}${categoryPanel(data.categories || [])}</div>
            <div class="rs-analytics-lower-grid">${leaderTable(data.leaders || [], categories, selection.state.sort)}
                <div class="rs-analytics-side-grid">${platformPanel(data.platforms || [], data.metrics?.clicks)}${needsAttention(data.metrics || {})}</div>
            </div>${dataNote}`;
    } catch (error) {
        console.error('Resource analytics unavailable:', error.code || error.message);
        status = 503;
        panel = '<section class="rs-card rs-analytics-error" role="alert"><h1>Analytics are unavailable</h1><p>Resource analytics could not be loaded. Please try again later.</p></section>';
    }
    return {
        html: `<!doctype html><html lang="en"><head>${adminHead('Resource analytics')}<link rel="stylesheet" href="/css/resource-studio.css"><link rel="stylesheet" href="/css/resource-studio-analytics.css"><script type="module" src="/js/resource-studio-analytics.js"></script></head><body>${adminTopbar('dashboard')}
            <main id="admin-main" tabindex="-1" class="admin-container rs-overview rs-analytics">${panel}</main></body></html>`,
        status
    };
}
