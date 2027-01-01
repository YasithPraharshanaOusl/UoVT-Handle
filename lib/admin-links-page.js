import { renderCategoryIcon } from './category-icons.js';
// The Resource links page of the admin: find a link, open it in a side panel to fix its details, choose who can see it, pause or delete it.
// The POST handling stays in pages/team/admin/settings.jsx (and the stores); this file only draws the page.
// The audience picker groups departments under University › Faculty (and degree courses under University › Department) and is searchable,
// so it stays usable when there are hundreds of departments.
import { escapeHtml } from './html.js';
import { icon } from './admin-ui.js';
import { adminHead, adminTopbar } from './admin-layout.js';
import { extraBadges } from './library-extras.js';
import { pageHeader, flash, drawer, sectionTabs } from './admin-sections.js';
import { RESOURCE_SORTS, DEFAULT_SORT } from './resource-sort.js';
import { periodLabel, periodOptions } from './library-period.js';
import { termWord, termTitle } from './term-structure.js';
import { batchLabel, NO_BATCH } from './resource-batch.js';
import { SAMPLE_PICTURES } from './subject-image.js';
import { detectResourcePlatform } from '../pages/js/resource-link-platform.js';
import { rowCheck, renderBulkBar, renderMatchingNotes, renderBulkDrawer, placeChoices } from './admin-links-bulk.js';

const CATEGORY_LABELS = { lectureVideo: 'Lecture videos', pastPaper: 'Past papers', lecturePresenNote: 'Lecture notes', shortNote: 'Short notes', studentHandbook: 'Student handbook', otherDocuments: 'Other documents' };
const LINK_TYPES = [['yt', 'YouTube'], ['telegram', 'Telegram'], ['drive', 'Google Drive'], ['whatsapp', 'WhatsApp'], ['default', 'Other link']];
const MAX_AUDIENCE_PILLS = 3;

const fmtDay = value => value ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const pill = (text, kind = '', title = '') => `<span class="am-pill${kind ? ' ' + kind : ''}"${title ? ` title="${escapeHtml(title)}"` : ''}>${escapeHtml(text)}</span>`;
function compactClickCount(value) {
    if (value == null) return '—';
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return '—';
    const units = ['', 'K', 'M', 'B', 'T', 'Q'];
    let i = 0, scaled = n;
    while (scaled >= 1000 && i < units.length - 1) { scaled /= 1000; i++; }
    let rounded = Number(scaled.toFixed(2));
    if (rounded >= 1000 && i < units.length - 1) { rounded = 1; i++; }
    return String(rounded) + units[i];
}

export function studioPlatformIcon(platform) {
    const icons = {
        drive: ['Google Drive','<path fill="#0F9D58" d="M8 2h8L8 16H0z"/><path fill="#F4B400" d="M16 2 24 16h-8L8 2z"/><path fill="#4285F4" d="M0 16h24l-4 6H4z"/>'],
        yt: ['YouTube','<rect x="1" y="4" width="22" height="16" rx="5" fill="#FF0033"/><path d="m10 8 6 4-6 4z" fill="#fff"/>'],
        telegram: ['Telegram','<circle cx="12" cy="12" r="11" fill="#229ED9"/><path d="m5 11 14-6-3 14-5-4-3 3 1-6 8-5-10 6z" fill="#fff"/>'],
        whatsapp: ['WhatsApp','<path fill="#25D366" d="M12 1a11 11 0 0 0-9.5 16.5L1 23l5.7-1.5A11 11 0 1 0 12 1z"/><path fill="#fff" d="M8 6c-2 0-3 3-1 6 2 4 6 6 9 5 2-1 2-3 1-3l-3-1-1 2c-2-1-4-3-4-4l1-1-1-4z"/>']
    };
    const [name, shape] = icons[platform] || ['Web link','<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18" fill="none" stroke="currentColor" stroke-width="1.6"/>'];
    return `<span class="rs-link-indicator rs-platform-icon" role="img" tabindex="0" title="${name}" aria-label="${name}" style="display:inline-flex;align-items:center;justify-content:center;background:transparent;border:0;box-shadow:none"><svg width="20" height="20" viewBox="0 0 24 24" style="width:20px;height:20px" aria-hidden="true">${shape}</svg></span>`;
}

function studioLinkStatus(resource) {
    const status = resource.link_status === 'broken' ? 'Broken' : resource.link_status === 'ok' ? 'Healthy' : !resource.link_checked_at ? 'Not checked' : [401,403].includes(Number(resource.link_status_code)) ? 'Restricted' : 'Unverified';
    const paths = {
        Healthy: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
        Broken: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/>',
        Restricted: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
        Unverified: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01"/>',
        'Not checked': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
    };
    const glyph = path => `<svg width="18" height="18" style="width:18px;height:18px;flex:none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    const detail = (label, description, content, kind) => `<span class="rs-link-indicator ${kind}" tabindex="0" role="img" aria-label="${escapeHtml(description)}" title="${escapeHtml(description)}" style="display:inline-flex;align-items:center;justify-content:flex-start;gap:2px;white-space:nowrap;flex:none;line-height:1;min-height:24px;background:transparent!important;border:0!important;box-shadow:none!important;padding:0!important">${content}</span>`;
    const health = detail(status, status + ' · ' + checkText(resource) + (resource.link_status_code ? ' HTTP ' + Number(resource.link_status_code) : ''), glyph(paths[status]), status === 'Healthy' ? 'is-ok' : status === 'Broken' ? 'is-bad' : status === 'Not checked' ? '' : 'is-warn');
    const count = Number(resource.same_link) || 0;
    return health + (count > 1 ? detail('Same link ×' + count, 'Same link ×' + count + ' — URL used in ' + count + ' resource records.', glyph('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>') + '<span>' + count + '</span>', '') : '');
}

function checkText(resource) {
    if (!resource.link_checked_at) return 'Not checked yet.';
    const day = fmtDay(resource.link_checked_at);
    if (resource.link_status === 'ok') return `Worked when checked on ${day}.`;
    if (resource.link_status === 'broken') return `Did not work when checked on ${day}${resource.link_status_code ? ' (answer ' + resource.link_status_code + ')' : ''}.`;
    return `Could not be checked on ${day}${resource.link_status_code ? ' (answer ' + resource.link_status_code + ')' : ''}. Some sites refuse automatic checks; open the link to see.`;
}
const isLive = department => Boolean(department.active && department.faculty_active && department.university_active);

function resourcePeriodLabel(resource, termLabel = 'Semester') {
    if (resource.semester !== null && resource.semester !== undefined && resource.semester !== '') {
        return periodLabel(resource.semester, termTitle(termLabel));
    }
    if (resource.study_year !== null && resource.study_year !== undefined && resource.study_year !== '') {
        const y = Number(resource.study_year);
        return `Year ${y} (every ${termWord(termLabel)} of that year)`;
    }
    return 'Whole degree programme';
}

function audienceOf(resource) {
    if (resource.admin_only) return { mode: 'admin', pills: pill('Only admin', 'is-warn', 'Hidden from students'), text: 'only admin hidden' };
    if (resource.visible_to_all_departments) return { mode: 'public', pills: pill('Everyone', 'is-info', 'All registered students, including other universities'), text: 'everyone public all students' };
    const names = [
        ...(resource.department_names || []).map(name => String(name).split(' → ').pop()),
        ...(Array.isArray(resource.scope_names) ? resource.scope_names : []).map(name => String(name).split(' → ').pop())
    ];
    const full = [...(resource.department_names || []), ...(Array.isArray(resource.scope_names) ? resource.scope_names : [])];
    const courseIds = (resource.degree_course_ids || []).map(String);
    const mode = !(resource.department_names || []).length && courseIds.length ? 'course' : 'selected';
    if (!names.length) return { mode, pills: pill('Nobody can see it yet', 'is-warn'), text: '' };
    const shown = names.slice(0, MAX_AUDIENCE_PILLS).map((name, index) => pill(name, '', full[index]));
    const rest = names.length - shown.length;
    if (rest > 0) shown.push(pill(`+${rest} more`, '', full.slice(MAX_AUDIENCE_PILLS).join('\n')));
    return { mode, pills: shown.join(''), text: full.join('\n') };
}

function studioFeedback(resource) {
    const available = resource.up != null && resource.down != null;
    const up = Math.max(0, Number(resource.up) || 0), down = Math.max(0, Number(resource.down) || 0);
    const total = up + down, ratio = total ? 100 * up / total : 0;
    const detail = available
        ? up.toLocaleString('en-GB') + ' likes · ' + down.toLocaleString('en-GB') + ' dislikes'
        : 'Feedback unavailable';
    const upIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v11H3V10h4Zm4 11h6.2a2 2 0 0 0 1.9-1.4l2-6.5A2 2 0 0 0 19.2 10H14l.8-4.1A2.5 2.5 0 0 0 12.4 3L7 10v11h4Z"/></svg>';
    const downIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 14V3H3v11h4Zm4-11h6.2a2 2 0 0 1 1.9 1.4l2 6.5A2 2 0 0 1 19.2 14H14l.8 4.1a2.5 2.5 0 0 1-2.4 2.9L7 14V3h4Z"/></svg>';
    return `<div class="rs-rating"><span class="rs-link-indicator rs-feedback-compact rs-feedback-youtube" tabindex="0" role="img" title="${escapeHtml(detail)}" aria-label="${escapeHtml(detail)}">
        <span class="rs-feedback-percent">${available ? (total ? ratio.toFixed(1) + '%' : '0%') : '—'}</span>
        <span class="rs-feedback-counts" aria-hidden="true">
            <span class="rs-feedback-up">${upIcon}<b>${available ? compactClickCount(up) : '—'}</b></span>
            <span class="rs-feedback-down">${downIcon}<b>${available ? compactClickCount(down) : '—'}</b></span>
        </span>
        <span class="rs-rating-track" aria-hidden="true"><span style="width:${ratio}%"></span></span>
    </span></div>`;
}

function studioVisibility(resource) {
    const scopes = Array.isArray(resource.scope_names) ? resource.scope_names : [];
    const departments = resource.department_names || [];
    const types = new Set(departments.length ? ['Department'] : []);
    for (const name of scopes) {
        const prefix = String(name).split(' · ')[0];
        types.add(prefix === 'Degree course' ? 'Degree' : ['University', 'Faculty'].includes(prefix) ? prefix : 'Selected');
    }
    if ((resource.degree_course_ids || []).length) types.add('Degree');
    const label = !resource.active ? 'Hidden' : resource.admin_only ? 'Admin only' : resource.visible_to_all_departments ? 'Public' : types.size > 1 ? 'Mixed access' : [...types][0] || 'No access';
    const names = [...departments, ...scopes];
    const description = label === 'Public' ? 'All registered students' : label === 'Admin only' ? 'Administrators only' : [label === 'Hidden' ? 'Hidden from students' : '', ...names].filter(Boolean).join('\n') || 'No academic scope listed';
    const shapes = {
        'Degree': '<path d="m2 9 10-5 10 5-10 5-10-5Zm4 2v6c4 3 8 3 12 0v-6m4-2v7"/>',
        'University': '<path d="m3 9 9-6 9 6M4 10h16M6 10v9m6-9v9m6-9v9M3 21h18"/>',
        'Faculty': '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M7 8h2m6 0h2M7 12h2m6 0h2m-7 9v-5h4v5"/>',
        'Department': '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4H6v4m6-4h6v4"/>',
        'Public': '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18"/>',
        'Hidden': '<path d="m3 3 18 18M10 10a3 3 0 0 0 4 4M6 6c-3 2-4 6-4 6s4 7 10 7c2 0 4-1 5-2M10 5c6-1 10 3 12 7l-2 3"/>',
        'Admin only': '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z"/><path d="m9 12 2 2 4-4"/>',
        'Mixed access': '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
        'No access': '<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>'
    };
    const initials = ({'Degree':'Deg','University':'Uni','Faculty':'Fac','Department':'Dept','Public':'Pub','Hidden':'Hid','Admin only':'Adm','Mixed access':'Mix','No access':'None','Selected':'Sel'})[label] || label;
    const degreeCount = Math.max(
        (resource.degree_course_ids || []).length,
        scopes.filter(name => String(name).split(' · ')[0] === 'Degree course').length
    );
    const detail = label === 'Degree' && degreeCount
        ? `${degreeCount} degree programmes selected\n${description}`
        : description;
    const tooltip = label + '\n' + detail;
    const countBadge = label === 'Degree' && degreeCount > 0
        ? `<span class="rs-visibility-count" aria-hidden="true">×${degreeCount}</span>`
        : '';
    return `<span class="rs-link-indicator rs-visibility-icon" tabindex="0" role="img" title="${escapeHtml(tooltip)}" aria-label="${escapeHtml(tooltip)}"><span class="rs-visibility-mark"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[label] || shapes['Department']}</svg>${countBadge}</span><span class="rs-category-initials" aria-hidden="true">${escapeHtml(initials)}</span></span>`;
}

function departmentPicker(departments, selected = new Set()) {
    const groups = new Map();
    for (const department of departments.filter(isLive)) {
        const key = `${department.university} › ${department.faculty}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(department);
    }
    if (!groups.size) return '<p class="am-hint">No active departments are available yet. Add one under Organisation.</p>';
    return [...groups].map(([label, list]) => `<details class="am-picker-group" data-picker-group>
        <summary>${escapeHtml(label)}<span class="am-hint">${list.length}</span></summary>
        <div class="am-picker-tools"><button type="button" class="am-link-button" data-picker-all>Tick or untick all</button></div>
        ${list.map(department => `<label class="am-picker-item" data-picker-item data-text="${escapeHtml(`${label} ${department.name}`.toLowerCase())}"><input type="checkbox" name="departmentIds" value="${escapeHtml(String(department.id))}"${selected.has(String(department.id)) ? ' checked' : ''}><span>${escapeHtml(department.name)}</span></label>`).join('')}
    </details>`).join('');
}

function coursePicker(courses) {
    const groups = new Map();
    for (const course of courses) {
        const key = `${course.university} › ${course.departmentName}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(course);
    }
    return [...groups].map(([label, list]) => `<details class="am-picker-group" data-picker-group>
        <summary>${escapeHtml(label)}<span class="am-hint">${list.length}</span></summary>
        <div class="am-picker-tools"><button type="button" class="am-link-button" data-picker-all>Tick or untick all</button></div>
        ${list.map(course => `<label class="am-picker-item" data-picker-item data-text="${escapeHtml(`${label} ${course.name}`.toLowerCase())}"><input type="checkbox" name="degreeCourseIds" value="${course.id}" data-label="${escapeHtml(course.departmentName + ' → ' + course.name)}"><span>${escapeHtml(course.name)}</span></label>`).join('')}
    </details>`).join('');
}

function hiddenFilters(f) {
    return `<input type="hidden" name="resourceSearch" value="${escapeHtml(f.search)}"><input type="hidden" name="resourceVisibility" value="${escapeHtml(f.visibility)}">
        <input type="hidden" name="resourceCover" value="${escapeHtml(f.cover || "all")}"><input type="hidden" name="resourceStatus" value="${escapeHtml(f.status)}"><input type="hidden" name="resourcePage" value="${escapeHtml(String(f.page))}">
        <input type="hidden" name="resourceCategory" value="${escapeHtml(f.category || '')}"><input type="hidden" name="resourceBatch" value="${escapeHtml(f.batch || '')}">
        <input type="hidden" name="resourceUniversity" value="${escapeHtml(f.audience?.university || '')}"><input type="hidden" name="resourceFaculty" value="${escapeHtml(f.audience?.faculty || '')}">
        <input type="hidden" name="resourceDepartment" value="${escapeHtml(f.audience?.department || '')}"><input type="hidden" name="resourceCourse" value="${escapeHtml(f.audience?.course || '')}">
        <input type="hidden" name="resourceSemester" value="${escapeHtml(f.semester || '')}"><input type="hidden" name="resourceSort" value="${escapeHtml(f.sort || DEFAULT_SORT)}">`;
}

function safeCoverUrl(value) {
    return typeof value === 'string' &&
        (/^https:\/\//i.test(value) || SAMPLE_PICTURES.some(item => item.value === value) || /^\/subject-images\/[A-Za-z0-9_.-]+$/.test(value))
        ? value : '';
}

/** The whole page. `ctx`: resources, departments, pickableCourses, filters {search, visibility, status, category, batch, batchChoices, page, pageSize, total, pageCount}, base, message, messageType, editId. */
export function renderLinksPage(ctx) {
    const { resources, departments, pickableCourses, filters, studio = false } = ctx;
    const base = studio ? '/team/resource-studio/library' : ctx.base;
    const termLabel = ctx.termLabel === undefined ? 'Semester' : ctx.termLabel; // null = the degrees use different names
    const word = termWord(termLabel), Word = termTitle(termLabel);
    const categories = Array.isArray(ctx.categories) ? ctx.categories : [];
    const hidden = hiddenFilters(filters);
    const bulkChoices = ctx.placeChoice || placeChoices({ universities: ctx.universities || [], faculties: ctx.faculties || [], departments: departments || [], degreeRows: ctx.degreeRows || [], pickableCourses: pickableCourses || [] });
    const link = (patch = {}) => {
        const merged = { resourceSearch: filters.search, resourceVisibility: filters.visibility, resourceStatus: filters.status, resourceCover: filters.cover, resourceCategory: filters.category, resourceBatch: filters.batch, resourceUniversity: filters.audience?.university, resourceFaculty: filters.audience?.faculty, resourceDepartment: filters.audience?.department, resourceCourse: filters.audience?.course, resourceSemester: filters.semester, resourceSort: filters.sort, resourcePage: filters.page, ...patch };
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(merged)) {
            if (value === '' || value == null || value === 'all' || (key === 'resourceSort' && value === DEFAULT_SORT) || (key === 'resourcePage' && Number(value) === 1)) continue;
            params.set(key, String(value));
        }
        const text = params.toString();
        return base + (text ? '?' + text : '');
    };
    const placeFilters = filters.audience || { university: '', faculty: '', department: '', course: '', level: '', facultyOptions: [], departmentOptions: [], courseOptions: [], manyUniversities: false };
    const placeCount = [placeFilters.level ? 1 : 0, filters.semester !== '' && filters.semester !== undefined ? 1 : 0].reduce((a, b) => a + b, 0);
    const filtered = Boolean(filters.search || filters.visibility !== 'all' || filters.status !== 'all' || (filters.cover && filters.cover !== 'all') || filters.category || filters.batch || placeCount);
    const start = filters.total ? (filters.page - 1) * filters.pageSize + 1 : 0;
    const end = Math.min(filters.page * filters.pageSize, filters.total);

    const rows = resources.map(resource => {
        const audience = audienceOf(resource);
        const platform = detectResourcePlatform(resource.link_url) || resource.link_type;
        const categoryLabel = categories.find(item => item.slug === resource.category)?.label || CATEGORY_LABELS[resource.category] || resource.category;
        const periodText = resourcePeriodLabel(resource, termLabel);
        const fill = {
            _title: resource.subject_title, _subtitle: `${categoryLabel} · ${periodText}${resource.batch ? ' · ' + batchLabel(resource.batch) : ''}`,
            resourceId: String(resource.id), category: resource.category, semester: resource.semester !== null && resource.semester !== undefined ? String(resource.semester) : '0', subjectTitle: resource.subject_title, batch: resource.batch || '',
            subjectImageWas: resource.subject_image_url || '', subjectImageSample: SAMPLE_PICTURES.some(item => item.value === resource.subject_image_url) ? resource.subject_image_url : '',
            subjectImageUrl: /^https:/.test(resource.subject_image_url || '') ? resource.subject_image_url : '', linkLabel: resource.link_label, linkType: platform, linkUrl: resource.link_url,
            visibilityMode: audience.mode, departmentIds: (resource.department_ids || []).map(String), degreeCourseIds: (resource.degree_course_ids || []).map(String),
            active: resource.active ? 'false' : 'true', isActive: Boolean(resource.active),
            toggleLabel: resource.active ? 'Hide from students' : 'Show to students',
            reportCount: String(Number(resource.report_count) || 0), hasReports: Number(resource.report_count) > 0,
            checkText: checkText(resource),
            description: resource.description || '',
            sourceText: (() => { try { return new URL(resource.link_url).hostname.replace(/^www\./, ''); } catch { return 'Source unavailable'; } })(),
            platformText: ({ yt: 'YouTube', drive: 'Google Drive', telegram: 'Telegram', whatsapp: 'WhatsApp' })[platform] || 'Web',
            accessSummary: audience.text,
            accessCount: resource.visible_to_all_departments ? 'All students' : resource.admin_only ? 'Admin only' :
                `${new Set([...(resource.department_names || []), ...(resource.scope_names || [])]).size} selected targets`,
            engagementText: `${Number(resource.opens) || 0} clicks · ${Number(resource.up) || 0} likes · ${Number(resource.down) || 0} dislikes`,
            coverUrl: safeCoverUrl(resource.subject_image_url || resource.automatic_image_url || ''),
            stateText: resource.active ? 'Visible: the students chosen below can open it.' : 'Hidden: no student sees it. It is kept here and can be shown again.'
        };
        const coverStatus = resource.subject_image_url ? "manual" : resource.cover_status || "pending";
        const coverImage = resource.subject_image_url || resource.automatic_image_url || "";
        const safeImage = safeCoverUrl(coverImage);
        const coverInfo = `${escapeHtml(({yt:"YouTube",drive:"Google Drive",telegram:"Telegram",whatsapp:"WhatsApp"})[platform] || "Web link")} · ${escapeHtml(coverStatus === "pending" ? "Missing cover" : coverStatus)}`;
        const metadata = [
            ['Resource ID', resource.id], ['Category', categoryLabel], ['Period', periodText],
            ['Platform', ({yt:'YouTube',drive:'Google Drive',telegram:'Telegram',whatsapp:'WhatsApp'})[platform] || platform],
            ['Access', fill.accessCount], ['Cover', coverStatus], ['Added by', resource.added_by],
            ['Date added', resource.created_at && new Date(resource.created_at).toLocaleDateString('en-GB',{timeZone:'Asia/Colombo'})],
            ['Clicks', resource.opens], ['Likes', resource.up], ['Dislikes', resource.down],
            ['Link status', checkText(resource)]
        ].filter(([,v])=>v!=null && v!=='').map(([k,v])=>k+': '+v).join('\n');
        const infoButton = `<button type="button" class="rs-metadata-info" title="${escapeHtml('Open resource inspector\n'+metadata)}" aria-label="Open resource inspector for ${escapeHtml(resource.subject_title)}" data-drawer-open="link-drawer" data-resource="${Number(resource.id)}" data-fill="${escapeHtml(JSON.stringify(fill))}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/></svg></button>`;
        const thumbnail = `<span class="p2-thumb" title="${coverInfo}">${safeImage ? `<img data-p2-thumbnail src="${escapeHtml(coverImage)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="56" height="40">` : ""}${icon("link",15)}${studio ? '' : '<small>' + coverInfo + '</small>'}</span>`;
        const opener = `<button type="button" class="${studio ? "am-icon-button" : "admin-secondary-button"}" aria-label="Edit resource" title="Edit resource" data-drawer-open="link-drawer" data-resource="${Number(resource.id)}" data-fill="${escapeHtml(JSON.stringify(fill))}"${ctx.editId === Number(resource.id) ? ' data-open-on-load' : ''}>${icon('edit', 15)}${studio ? '' : '<span>Edit</span>'}</button>`;
        const searchable = `${resource.category} ${categoryLabel} ${periodText} ${resource.subject_title} ${resource.description || ''} ${resource.added_by || ''} ${resource.batch || ''} ${resource.link_label} ${audience.text}`;
        return `<li class="am-row am-link-row${resource.active ? '' : ' is-off'}" data-search="${escapeHtml(searchable.toLowerCase())}">
            ${rowCheck(resource)}
            <div class="am-row-main">
                ${studio ? thumbnail + `<div class="rs-info">` : ''}${studio
                    ? `<div class="rs-title-line"><button type="button" class="am-row-title rs-inspector-open" data-drawer-open="link-drawer" data-resource="${Number(resource.id)}" data-fill="${escapeHtml(JSON.stringify(fill))}">${escapeHtml(resource.subject_title)}</button>${infoButton}</div><p class="am-row-sub rs-link-title" title="${escapeHtml(resource.link_label || fill.sourceText)}">${escapeHtml(resource.link_label || fill.sourceText || "Link title unavailable")}</p>`
                    : `<p class="am-row-title">${escapeHtml(resource.subject_title)}</p>`}
                ${studio ? '' : `<p class="am-row-sub">${escapeHtml(categoryLabel)} · ${escapeHtml(periodText)}${resource.batch ? ` · ${escapeHtml(batchLabel(resource.batch))}` : ''} · ${escapeHtml(resource.link_label)}</p>
                <p class="am-row-sub">${studio ? coverInfo + ' · ' : ''}${resource.added_by ? `Added by ${escapeHtml(resource.added_by)}` : 'Added'}${resource.created_at ? ` · ${escapeHtml(new Date(resource.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Colombo' }))}` : ''}</p>`}
                ${studio ? '</div>' : thumbnail}<div class="am-audience">${studio ? `${studioVisibility(resource)}` : audience.pills}${studio ? "" : extraBadges(resource)}</div>
            </div>
            <div class="am-row-meta"${studio ? ' style="justify-content:flex-start!important;justify-self:stretch!important;text-align:left!important;gap:3px!important"' : ""}>${studio ? '' : resource.active ? pill('Visible', 'is-ok') : pill('Hidden')}${studio ? studioLinkStatus(resource) : resource.link_status === 'broken' ? pill('Broken', 'is-bad', checkText(resource)) : resource.link_status === 'ok' ? pill('Healthy', 'is-ok', checkText(resource)) : resource.link_checked_at ? pill([401,403].includes(Number(resource.link_status_code)) ? 'Restricted' : 'Unverified', 'is-warn', checkText(resource)) : pill('Not checked', '', checkText(resource))}${Number(resource.report_count) > 0 ? pill(`Reported by ${resource.report_count}`, 'is-warn', 'Students say this link does not work') : ''}</div>
            ${studio ? `<div class="rs-cell rs-category" data-label="Category"><span class="rs-link-indicator rs-category-icon" tabindex="0" role="img" title="${escapeHtml(categoryLabel + (resource.batch ? " · " + batchLabel(resource.batch) : ""))}" aria-label="${escapeHtml(categoryLabel + (resource.batch ? " · " + batchLabel(resource.batch) : ""))}" style="display:inline-flex;align-items:center;justify-content:center;background:transparent;border:0;box-shadow:none">${renderCategoryIcon(categories.find(item => item.slug === resource.category) || {icon_type:"library",icon_value:"folder"}, {size:20})}<span class="rs-category-initials" aria-hidden="true">${escapeHtml(categoryLabel.trim().split(/\s+/u).slice(0,2).map(word => Array.from(word)[0]?.toUpperCase() || "").join(""))}</span></span></div><div class="rs-cell rs-period" data-label="Period"><span class="rs-link-indicator rs-period-icon" tabindex="0" role="img" title="${escapeHtml(periodText)}" aria-label="${escapeHtml(periodText)}" style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap;background:transparent;border:0;box-shadow:none"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 4h3m3 0h2m-8 3h3"/></svg><span>${escapeHtml(/^\s*(?:Period|Semester|Term)\s+(\d+)\s*$/i.exec(periodText)?.[1] || periodText)}</span></span></div><div class="rs-cell rs-platform" data-label="Platform">${studioPlatformIcon(platform)}</div><div class="rs-cell rs-date" data-label="Date added" title="${escapeHtml(resource.added_by || "")}">${resource.created_at ? escapeHtml(new Date(resource.created_at).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Colombo"})) : "—"}</div>` : ""}
            ${studio ? `<div class="rs-cell rs-clicks" data-label="Clicks"><span class="rs-link-indicator rs-click-level" tabindex="0" role="img" data-level="${resource.opens == null ? 'unknown' : Number(resource.opens) === 0 ? 'none' : Number(resource.opens) < 10 ? 'low' : Number(resource.opens) < 50 ? 'medium' : 'high'}" title="${resource.opens == null ? 'Click count unavailable' : Number(resource.opens).toLocaleString('en-GB') + ' recorded student clicks'}" aria-label="${resource.opens == null ? 'Click count unavailable' : Number(resource.opens).toLocaleString('en-GB') + ' recorded student clicks'}" style="display:inline-flex;align-items:center;justify-content:center;gap:4px;width:auto;background:transparent;border:0;box-shadow:none"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 3 14 10-7 1-3 7L5 3Zm9 13 4 5M2 9h1M10 2v2"/></svg><span class="rs-click-number" style="font-variant-numeric:tabular-nums;white-space:nowrap">${compactClickCount(resource.opens)}</span></span></div>${studioFeedback(resource)}` : ""}
            <div class="am-row-actions">
                <button type="button" class="am-icon-button" data-p3-copy-url="${escapeHtml(resource.link_url)}" aria-label="Copy resource link" title="Copy resource link"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></button><a class="am-icon-button" href="${escapeHtml(resource.link_url)}" target="_blank" rel="noopener noreferrer" title="Open the link in a new tab" aria-label="Open ${escapeHtml(resource.subject_title)} in a new tab">${icon('link', 16)}</a>
                ${studio ? `<a class="am-icon-button" href="/team/resource-studio/access?resource=${Number(resource.id)}" title="Academic placements (${Number(resource.placement_count)||0})" aria-label="Manage academic placements (${Number(resource.placement_count)||0})"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="16" y="16" width="6" height="6" rx="1"/><path d="M12 8v4M5 16v-4h14v4"/></svg></a>` : ""}${opener}
            </div>
        </li>`;
    }).join('');

    const studioStatuses = [['all', 'All'], ['active', 'Visible'], ['inactive', 'Hidden'], ['broken-only', 'Broken'], ['reported', 'Reported'], ['duplicate', 'Duplicates'],
        ...(process.env.RESOURCE_PLACEMENTS === 'on' ? [['cross-university', 'Cross-university']] : [])];
    const statusChips = (studio ? studioStatuses : [['all', 'All links'], ['active', 'Visible'], ['inactive', 'Hidden'], ['broken', 'Broken or reported'], ['duplicate', 'Same link saved twice']])
        .map(([id, label]) => `<a class="am-chip-link" href="${escapeHtml(link({ resourceStatus: id, resourcePage: 1 }))}"${filters.status === id ? ' aria-current="true"' : ''}>${label}</a>`).join('');
    const activeFilters = [
        filters.search ? ['Search', filters.search, { resourceSearch: '', resourcePage: 1 }] : null,
        filters.status !== 'all' ? ['Status', studioStatuses.find(([id]) => id === filters.status)?.[1] || filters.status, { resourceStatus: 'all', resourcePage: 1 }] : null,
        filters.visibility !== 'all' ? ['Access', filters.visibility, { resourceVisibility: 'all', resourcePage: 1 }] : null,
        filters.cover && filters.cover !== 'all' ? ['Cover', filters.cover, { resourceCover: 'all', resourcePage: 1 }] : null,
        filters.category ? ['Category', categories.find(item => item.slug === filters.category)?.label || filters.category, { resourceCategory: '', resourceBatch: '', resourcePage: 1 }] : null,
        filters.batch ? ['Batch', filters.batch === NO_BATCH ? 'No batch' : filters.batch, { resourceBatch: '', resourcePage: 1 }] : null,
        placeCount ? ['Academic', [placeFilters.level, filters.semester].filter(Boolean).join(' · '), {
            ...(placeFilters.level ? { resourceUniversity: '', resourceFaculty: '', resourceDepartment: '', resourceCourse: '' } : {}),
            ...(filters.semester ? { resourceSemester: '' } : {}), resourcePage: 1
        }] : null
    ].filter(Boolean);
    const activeFilterChips = activeFilters.length ? `<nav class="rs-active-filters" aria-label="Active filters">${activeFilters.map(([label, value, patch]) =>
        `<a class="rs-active-filter" href="${escapeHtml(link(patch))}" aria-label="Remove ${escapeHtml(label)} filter: ${escapeHtml(value)}"><span>${escapeHtml(label)}: ${escapeHtml(value)}</span><span aria-hidden="true">×</span></a>`).join('')}
        <a class="rs-clear-filters" href="${escapeHtml(base)}">Clear all</a></nav>` : '';

    const detailsForm = `<form class="am-form" data-p1-form="link-details link-cover" method="POST" action="${escapeHtml(base)}">
            <section data-p1-view="link-details" class="am-form"><p class="am-section-title">Link details</p>
            <input type="hidden" name="action" value="update-resource-details"><input type="hidden" name="resourceId" value="">${hidden}
            <div class="am-form-row">
                <label>Category<select name="category" required>${categories.map(item => `<option value="${escapeHtml(item.slug)}">${escapeHtml(item.label)}${item.active === false ? ' (hidden)' : ''}</option>`).join('')}</select></label>
                <label>${Word} or tab<select name="semester" required>${periodOptions('1', { termLabel: Word })}</select></label>
            </div>
            <div class="am-form-row">
                <label>Subject name<input name="subjectTitle" maxlength="120" required></label>
                <label>Batch (optional)<input name="batch" maxlength="20" placeholder="e.g. 20/21 or 24" autocomplete="off"></label>
            </div>
            <div class="am-form-row">
                <label>Link name<input name="linkLabel" maxlength="100" required></label>
                <label>Link type<select name="linkType">${LINK_TYPES.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>
            </div>
            <label>Address (https only)<input name="linkUrl" type="url" inputmode="url" maxlength="2048" required></label>
            <p class="am-hint" data-platform-status role="status"></p>
            <p class="am-hint">Moving a link to another category or ${word} changes where students find it. A new address clears its last link check.</p>
            </section><section data-p1-view="link-cover" class="am-form"><p class="am-section-title">Cover image &amp; preview</p><div class="am-form-row">
                <label>Cover image (optional)<select name="subjectImageSample"><option value="">Automatic cover</option>${SAMPLE_PICTURES.map(item => `<option value="${escapeHtml(item.value)}">${escapeHtml(item.label)}</option>`).join('')}</select></label>
                <label>Custom image URL (optional)<input name="subjectImageUrl" type="url" maxlength="2048" placeholder="https://…" autocomplete="off"></label>
            </div>
            <p class="am-hint">The same cover applies to every link in this subject. A custom image URL takes priority over the sample. Clear both to use a generated cover or the default. Use Cover manager after saving to generate missing covers. No image files are uploaded.</p><input type="hidden" name="subjectImageWas" value="">
<div class="am-link-cover-preview" data-link-cover-preview aria-label="Cover preview"></div></section>
            <div class="am-form-actions"><a class="admin-secondary-button" data-fill-href="linkUrl" href="#" target="_blank" rel="noopener noreferrer">${icon('link', 15)}<span>Open link</span></a><button class="admin-button" type="submit">Save details &amp; cover</button></div>
        </form>`;

    const modes = [['public', 'Everyone'], ['selected', 'Departments'], ...(pickableCourses.length ? [['course', 'Degree courses']] : []), ['admin', 'Only admin']];
    const accessForm = `<form class="am-form" method="POST" action="${escapeHtml(base)}" data-picker>
            <p class="am-section-title">Who can see this link</p>
            <input type="hidden" name="action" value="update-visibility"><input type="hidden" name="resourceId" value="">${hidden}
            <div class="am-segment" role="radiogroup" aria-label="Who can see this link">${modes.map(([value, label]) => `<label><input type="radio" name="visibilityMode" value="${value}"${value === 'public' ? ' checked' : ''}>${label}</label>`).join('')}</div>
            <p class="am-hint" data-picker-hint="public">Every registered student, including other universities, can open it.</p>
            <div class="am-picker" data-picker-panel="selected" hidden>
                <input type="search" data-picker-search placeholder="Search university, faculty or department" aria-label="Search departments" autocomplete="off">
                <div class="am-picker-box">${departmentPicker(departments)}</div>
                <p class="am-picker-summary" data-picker-summary aria-live="polite"></p>
            </div>
            ${pickableCourses.length ? `<div class="am-picker" data-picker-panel="course" hidden>
                <p class="am-hint">Only departments with more than one degree appear here. Students see the link when they follow a course you tick.</p>
                <input type="search" data-picker-search placeholder="Search university, department or degree" aria-label="Search degree courses" autocomplete="off">
                <div class="am-picker-box">${coursePicker(pickableCourses)}</div>
                <p class="am-picker-summary" data-picker-summary aria-live="polite"></p>
            </div>` : ''}
            <div class="am-form-actions"><button class="admin-button" type="submit">Save access</button></div>
        </form>`;

    const statusForm = `<div class="am-form"><p class="am-section-title">Status</p><p class="am-hint" data-fill-text="stateText"></p><p class="am-hint" data-fill-text="checkText"></p>
            <form method="POST" action="${escapeHtml(base)}"><input type="hidden" name="action" value="toggle-resource"><input type="hidden" name="resourceId" value=""><input type="hidden" name="active" value="">${hidden}
                <button class="admin-secondary-button" type="submit" data-fill-text="toggleLabel">Hide from students</button></form></div>`;
    const reportsForm = `<div class="am-form" data-fill-show="hasReports" hidden><p class="am-section-title">Students' reports</p>
            <p class="am-hint"><span data-fill-text="reportCount"></span> student(s) said this link does not work. Fix the address, then mark the reports Fixed in Reports.</p>
            <a class="admin-secondary-button" href="/team/admin/link-reports">Open Reports</a></div>`;
    const dangerForm = `<div class="am-danger-zone"><h3>Delete this link</h3><p>The link and who could see it are removed for good. Hide it instead if you may need it again.</p>
            <form method="POST" action="${escapeHtml(base)}" data-confirm="Permanently delete this link and its access settings? This cannot be undone.">
                <input type="hidden" name="action" value="delete-resource"><input type="hidden" name="resourceId" value="">${hidden}
                <button class="admin-danger-button" type="submit">${icon('trash', 15)}<span>Delete link</span></button></form></div>`;

    const health = ctx.linkHealth;
    const job = ctx.linkJob;
    const running = Boolean(job && job.running);
    const healthStrip = health ? `<section class="am-health" aria-label="Link health" data-link-check data-running="${running ? 'true' : 'false'}" data-status-url="/team/admin/link-check-status" data-done-url="${escapeHtml(link({}))}">
            <div class="am-health-text">
                <p class="am-health-line" role="status" data-link-check-text>${running
                    ? `Checking links… ${job.done} of ${job.total} done`
                    : health.last_checked ? `<strong>Last check · ${escapeHtml(fmtDay(health.last_checked))}</strong> <span>${Number(health.broken)} broken · ${Number(health.unsure)} unverified · ${Number(health.reported)} reported</span>` : 'No checks yet. Check all links to find broken resources.'}</p>
                <progress class="am-health-bar" max="${running ? job.total : 1}" value="${running ? job.done : 0}"${running ? '' : ' hidden'}></progress>
            </div>
            <form method="POST" action="${escapeHtml(base)}"><input type="hidden" name="action" value="check-links">${hidden}
                <button class="admin-secondary-button" type="submit"${running ? ' disabled' : ''}>${icon('link', 15)}<span>Check all links</span></button></form>
        </section>` : '';
    // While a check runs the page asks for progress; when it is over the page GOES to the plain list (data-done-url). It must never reload itself:
    // this page may be the answer to a form, and a reload would send that form again (the old loop: every finished check started the next).
    const checkScript = running ? `<script>
        (() => {
            const box = document.querySelector('[data-link-check]');
            if (!box) return;
            const text = box.querySelector('[data-link-check-text]');
            const bar = box.querySelector('progress');
            let failures = 0;
            const tick = async () => {
                try {
                    const response = await fetch(box.dataset.statusUrl, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
                    const answer = await response.json();
                    if (!response.ok) throw new Error('status');
                    failures = 0;
                    if (answer.running) {
                        text.textContent = 'Checking links… ' + answer.done + ' of ' + answer.total + ' done';
                        bar.max = answer.total || 1; bar.value = answer.done;
                        setTimeout(tick, 2000);
                    } else if (document.querySelector('dialog[open], .am-drawer.is-open, [data-bulk] .is-selected, #cover-activity:not([hidden])')) {
                        // Never navigate away from an open editor, a bulk selection or a cover batch.
                        bar.hidden = true;
                        const link = document.createElement('a');
                        link.href = box.dataset.doneUrl || window.location.pathname;
                        link.textContent = 'View updated results';
                        text.replaceChildren('Link check complete. ', link);
                    } else { window.location.replace(box.dataset.doneUrl || window.location.pathname); }
                } catch (error) {
                    failures += 1; // one missed answer is not the end: try again a few times before giving up
                    if (failures < 4) setTimeout(tick, 3000); else text.textContent = 'The progress could not be read. Reload the page in a moment.';
                }
            };
            setTimeout(tick, 1500);
        })();
    </script>` : '';

    // Category first; the Batch box appears only once a category is chosen and lists just the batches that exist in it (newest first).
    const choices = filters.batchChoices || { batches: [], withoutBatch: 0 };
    const categoryField = categories.length ? `<label class="am-field"><span>Category</span><select name="resourceCategory" data-filter-category onchange="if (this.form.elements.resourceBatch) this.form.elements.resourceBatch.value = ''; this.form.requestSubmit()">
                <option value="">All categories</option>${categories.map(item => `<option value="${escapeHtml(item.slug)}"${filters.category === item.slug ? ' selected' : ''}>${escapeHtml(item.label)}${item.active === false ? ' (hidden)' : ''}</option>`).join('')}</select></label>` : '';
    const batchField = filters.category && choices.batches.length ? `<label class="am-field"><span>Batch</span><select name="resourceBatch" data-filter-batch onchange="this.form.requestSubmit()">
                <option value="">All batches</option>${choices.batches.map(item => `<option value="${escapeHtml(item.batch)}"${filters.batch === item.batch ? ' selected' : ''}>${escapeHtml(batchLabel(item.batch))} (${item.total})</option>`).join('')}${choices.withoutBatch ? `<option value="${NO_BATCH}"${filters.batch === NO_BATCH ? ' selected' : ''}>No batch recorded (${choices.withoutBatch})</option>` : ''}</select></label>` : '';

    // Where the link is set: each choice narrows the next one and clears the ones below it; the page reloads after every choice (works without scripts).
    const hiddenMark = item => (item.active === false || item.university_active === false || item.faculty_active === false ? ' (hidden)' : '');
    const placeSelect = (name, label, value, options, clears) => `<label class="am-field"><span>${label}</span><select name="${name}" data-filter-place="${name}" onchange="${clears.map(other => `if (this.form.elements.${other}) this.form.elements.${other}.value = '';`).join(' ')} this.form.requestSubmit()">${options}</select></label>`;
    const optionFor = (item, value, text) => `<option value="${escapeHtml(String(item.id))}"${String(item.id) === String(value) ? ' selected' : ''}>${escapeHtml(text)}</option>`;
    const grouped = (items, groupOf, value, textOf) => {
        const groups = new Map();
        for (const item of items) {
            const key = groupOf(item);
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(item);
        }
        if (groups.size <= 1) return items.map(item => optionFor(item, value, textOf(item))).join('');
        return [...groups].map(([label, list]) => `<optgroup label="${escapeHtml(label)}">${list.map(item => optionFor(item, value, textOf(item))).join('')}</optgroup>`).join('');
    };
    const universityList = Array.isArray(ctx.universities) ? ctx.universities : [];
    const placeFields = [
        placeFilters.manyUniversities ? placeSelect('resourceUniversity', 'University', placeFilters.university,
            `<option value="">All universities</option>${universityList.map(item => optionFor(item, placeFilters.university, item.name + hiddenMark(item))).join('')}`,
            ['resourceFaculty', 'resourceDepartment', 'resourceCourse']) : '',
        placeSelect('resourceFaculty', 'Faculty', placeFilters.faculty,
            `<option value="">All faculties</option>${grouped(placeFilters.facultyOptions, item => item.university, placeFilters.faculty, item => item.name + hiddenMark(item))}`,
            ['resourceDepartment', 'resourceCourse']),
        placeSelect('resourceDepartment', 'Department', placeFilters.department,
            `<option value="">All departments</option>${grouped(placeFilters.departmentOptions, item => (placeFilters.manyUniversities && !placeFilters.university ? item.university + ' › ' : '') + item.faculty, placeFilters.department, item => item.name + hiddenMark(item))}`,
            ['resourceCourse']),
        placeFilters.courseOptions.length ? placeSelect('resourceCourse', 'Degree', placeFilters.course,
            `<option value="">All degrees</option>${placeFilters.courseOptions.map(item => optionFor(item, placeFilters.course, item.name)).join('')}`, []) : '',
        `<label class="am-field"><span>Period / ${word}</span><select name="resourceSemester" data-filter-semester onchange="this.form.requestSubmit()"><option value="">All periods</option>${periodOptions(filters.semester, { termLabel: Word })}<option value="programme"${filters.semester === 'programme' ? ' selected' : ''}>Whole degree programme</option>${[1, 2, 3, 4].map(y => `<option value="year:${y}"${filters.semester === 'year:' + y ? ' selected' : ''}>Year ${y}</option>`).join('')}</select></label>`
    ].filter(Boolean).join('');
    const placeBlock = `<details class="am-more-filters"${placeCount ? ' open' : ''}><summary>${studio ? 'Academic filters' : 'Where it is set and ' + word}${placeCount ? `<span class="am-more-count">${placeCount}</span>` : ''}</summary>
            <div class="am-more-grid">${placeFields}</div>
            <p class="am-hint">Shows links chosen for that place or anything inside it. Links everyone can see are under <b>${studio ? 'Visibility' : 'Who sees it'} → Everyone</b>.</p></details>`;

    const sortField = `<label class="am-field"><span${studio ? ' class="admin-sr-only"' : ''}>Sort by</span><select name="resourceSort" onchange="this.form.requestSubmit()">${Object.values(RESOURCE_SORTS).map(item => `<option value="${item.id}"${(filters.sort || DEFAULT_SORT) === item.id ? ' selected' : ''}>${escapeHtml(item.label)}</option>`).join('')}</select></label>`;
    const filterCount = [filters.category, filters.batch, filters.visibility !== 'all', filters.cover && filters.cover !== 'all', placeCount].filter(Boolean).length;
    const clearFilters = filtered ? `<a class="admin-secondary-button" href="${escapeHtml(base)}">Clear filters</a>` : '';
    const content = `<nav class="am-chips" aria-label="Link status">${statusChips}</nav>
        <form class="am-toolbar" method="GET" action="${escapeHtml(base)}" data-qa-compact-filters>
            <label class="am-field am-search"><span class="admin-sr-only">Search links</span>${studio ? '' : icon('search', 16)}<input type="search" name="resourceSearch" value="${escapeHtml(filters.search)}" maxlength="100" placeholder="${studio ? 'Search resources…' : 'Search subject, link, batch or department'}" aria-label="Search links"></label>
            ${studio ? `<button class="admin-button" type="submit">${icon('search', 17)}<span class="admin-sr-only">Search</span></button>
            <button type="button" class="admin-secondary-button rs-filter-toggle" aria-expanded="true" aria-controls="rs-filters" hidden>${icon('sliders', 17)} Filters${filterCount ? ' (' + filterCount + ')' : ''}</button>${sortField}${clearFilters}<div id="rs-filters" data-active="${filterCount}">` : ''}
            ${categoryField}${batchField}<label class="am-field"><span>Cover status</span><select name="resourceCover">${[["all","All covers"],["pending","Missing"],["generated","Generated"],["failed","Failed"],["unsupported","Unsupported"],["fallback","Fallback"],["manual","Manual"]].map(([value,label]) => `<option value="${value}"${(filters.cover||"all")===value?" selected":""}>${label}</option>`).join("")}</select></label>
            ${studio ? '' : sortField}
            <label class="am-field"><span>${studio ? 'Access' : 'Who sees it'}</span><select name="resourceVisibility" onchange="this.form.requestSubmit()">
                <option value="all"${filters.visibility === 'all' ? ' selected' : ''}>Everyone and selected</option><option value="public"${filters.visibility === 'public' ? ' selected' : ''}>Everyone (public)</option><option value="selected"${filters.visibility === 'selected' ? ' selected' : ''}>Selected departments or courses</option><option value="admin"${filters.visibility === 'admin' ? ' selected' : ''}>Only admin</option></select></label>
            ${studio ? `${placeBlock}</div>` : ''}
            <input type="hidden" name="resourceStatus" value="${escapeHtml(filters.status)}">
            ${studio ? '' : `<button class="admin-button" type="submit">Search</button>${clearFilters}${placeBlock}`}
        </form>
        ${studio ? activeFilterChips : ''}
        ${rows ? `<div data-bulk data-bulk-total="${filters.total}">
            ${renderMatchingNotes({ onPage: resources.length, total: filters.total })}
            <div class="am-listhead"><label class="am-check"><input type="checkbox" data-bulk-all><span${studio ? ' class="admin-sr-only"' : ''}>Select all ${resources.length.toLocaleString('en-GB')} on this page</span></label>${studio ? '<span data-column="resource">Resource</span><span data-column="category">Category</span><span data-column="period">Period</span><span data-column="platform">Platform</span><span data-column="access">Access</span><span data-column="status">Link status</span><span data-column="date">Date added</span><span data-column="clicks">Clicks</span><span data-column="feedback">Likes / dislikes</span><span data-column="actions">Actions</span>' : ''}</div>
            <ul class="am-list">${rows}</ul>
            ${studio ? renderBulkBar().replace('Change who sees them…', 'Change access') : renderBulkBar()}
            ${renderBulkDrawer({ base, hidden, choices: bulkChoices, place: placeFilters.level ? { level: placeFilters.level, id: placeFilters.id } : null, total: filters.total })}
        </div>` : `<p class="am-empty">${filtered ? 'No links match this search. Try a different word, or clear the filters.' : 'No resource links yet. Use <b>Add resource</b> to share the first one.'}</p>`}
        <nav class="am-pager" aria-label="Link pages">
            <span>${filters.total === 1 ? 'Showing 1 link' : `Showing ${start.toLocaleString()}–${end.toLocaleString()} of ${filters.total.toLocaleString()} links`}</span>
            ${filters.pageCount > 1 ? `<div class="am-pager-links">
                ${filters.page > 1 ? `<a class="admin-secondary-button" href="${escapeHtml(link({ resourcePage: filters.page - 1 }))}">Previous</a>` : ''}
                <span aria-current="page">Page ${filters.page.toLocaleString()} of ${filters.pageCount.toLocaleString()}</span>
                ${filters.page < filters.pageCount ? `<a class="admin-secondary-button" href="${escapeHtml(link({ resourcePage: filters.page + 1 }))}">Next</a>` : ''}
            </div>` : ''}
        </nav>`;

    const editFooter = studio ? `<button type="button" class="admin-secondary-button" data-rs-prev aria-keyshortcuts="Alt+ArrowUp" title="Previous resource (Alt + ↑)">← Previous</button>
        <span role="status" aria-label="Position on this page" data-rs-position></span>
        <button type="button" class="admin-secondary-button" data-rs-next aria-keyshortcuts="Alt+ArrowDown" title="Next resource (Alt + ↓)">Next →</button>`
        : '<button type="button" class="admin-secondary-button" data-drawer-close>Close</button>';
    return `<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Resource links')}
<link href="/css/library-cards.css" rel="stylesheet">
<script src="/js/library-card.js" defer></script>
<script src="/js/admin-link-cover-preview.js" defer></script>
<link href="/css/admin-cover-management.css" rel="stylesheet">
<script src="/js/admin-cover-management.js" defer></script>
</head>
<body>
    ${adminTopbar('links')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-settings-container">
        ${studio ? `<header class="rs-library-head">
            <h1>Library <span aria-label="matching resources">${Number(filters.total).toLocaleString('en-GB')} ${filters.total === 1 ? 'resource' : 'resources'}</span></h1>
            <nav class="rs-library-actions" aria-label="Library actions">
                <a class="rs-reports" href="/team/admin/link-reports">${icon('inbox',17)} Reports${health?.reported ? ' (' + Number(health.reported) + ')' : ''}</a>
                <a class="admin-secondary-button" href="/team/resource-studio/import">Bulk import</a>
                <a class="admin-button" href="/team/admin/submit">${icon('plus',18)} Add resource</a>
            </nav>
        </header>` : `${pageHeader({ title: 'Resource links', intro: 'Every link students can open. Find one, fix its details, choose who sees it, or hide it.', actions: `<a class="admin-button" href="/team/admin/submit">${icon('plus', 16)}<span>Add resource</span></a>` })}
        ${sectionTabs('links', 'links', { reports: Number(ctx.linkHealth?.reported) || 0 })}`}
        ${flash(ctx.message, ctx.messageType)}
        <div class="library-tools" role="group" aria-label="Resource maintenance">
            ${healthStrip}
            <button type="button" id="cover-open" class="admin-secondary-button" aria-haspopup="dialog" aria-controls="cover-management">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m4 18 5-4 3 2 5-5 4 4"/></svg>
                Cover manager<span id="cover-activity" hidden></span>
            </button>
        </div>
        <dialog class="cover-management" id="cover-management" aria-labelledby="cover-heading">
            <header class="cover-heading"><h2 id="cover-heading">Cover manager</h2>
                <button type="button" class="admin-secondary-button" id="cover-close" aria-label="Close cover manager" autofocus>${icon('close',18)}</button>
            </header>
            <div class="cover-body">
            <p class="am-hint">Generate thumbnails for resource links. Manual covers are always preserved.</p>
            <div class="cover-counts" aria-label="Cover status counts">
                ${[['pending','Missing'],['generated','Generated'],['manual','Manual'],['failed','Failed'],['unsupported','Unsupported'],['fallback','Fallback covers']].map(([key,label]) => `<div><span>${label}</span><strong data-cover-count="${key}">—</strong></div>`).join('')}
            </div>
            <div class="cover-actions">
                <label>Generation mode <select id="cover-mode"><option value="missing">Generate missing covers</option><option value="failed">Retry failed covers</option><option value="unsupported">Retry unsupported / fallback covers</option><option value="refresh">Refresh automatic covers</option></select></label>
                <button type="button" class="admin-button" id="cover-start">Generate covers</button>
                <button type="button" class="admin-secondary-button" id="cover-pause" disabled>Pause</button>
                <button type="button" class="admin-secondary-button" id="cover-cancel" disabled>Cancel</button>
            </div>
            <progress id="cover-progress" value="0" max="1"></progress>
            <p id="cover-status" role="status" aria-live="polite">Choose a mode, then select Generate covers to begin.</p>
            <details class="cover-issues"><summary>View failed, unsupported and fallback resources</summary>
                <p class="am-hint">Up to 100 resources. Fallback means no verified provider image was available.</p>
                <div class="cover-issues-scroll"><table><thead><tr><th scope="col">Select</th><th scope="col">Resource</th><th scope="col">Provider</th><th scope="col">Status</th></tr></thead><tbody id="cover-issues"></tbody></table></div><button type="button" class="admin-secondary-button" id="cover-retry-selected">Retry selected (max 2)</button>
            </details>
            <p class="am-hint">Two links per batch. You can close this panel while processing. Leaving the page stops new requests. Completed covers remain saved. Existing real covers are retained if a retry fails. Public folder metadata is checked without reading folder contents. Fallback covers are not actual file thumbnails.</p>
            </div>
        </dialog>
        ${content}
    </main>
    ${checkScript}
    <script src="/js/admin-bulk-audience.js" defer></script>
    ${drawer({ id: 'link-drawer', title: 'Link', subtitle: 'Resource link', wide: true, body: `<div data-p1-views><nav class="am-tabs p1-view-nav" aria-label="Resource inspector sections">${studio ? '<button type="button" data-p1-tab="link-inspector" aria-pressed="true">Overview</button>' : ''}<button type="button" data-p1-tab="link-details"${studio ? '' : ' aria-pressed="true"'}>Details</button><button type="button" data-p1-tab="link-cover">Cover</button><button type="button" data-p1-tab="link-access">Access</button><button type="button" data-p1-tab="link-settings">Settings</button></nav>${studio ? `<section data-p1-view="link-inspector" class="rs-inspector">
    <div class="rs-inspector-summary"><img data-fill-src="coverUrl" alt="" hidden><div><h3 data-fill-text="_title" data-autofocus tabindex="-1"></h3><p><span data-fill-text="platformText"></span> · <span data-fill-text="sourceText"></span> · ID <span data-fill-text="resourceId"></span></p></div></div>
    <div class="rs-inspector-actions"><button type="button" class="admin-secondary-button" data-fill-copy="linkUrl">Copy link</button><a class="admin-secondary-button" data-fill-href="linkUrl" target="_blank" rel="noopener noreferrer">Open resource</a></div>
    <section class="rs-inspector-description-card" aria-label="Resource description"><h3>Description</h3><p class="rs-inspector-description" data-fill-text="description"></p></section>
    <section class="rs-inspector-grants" aria-label="Access grants"><div class="rs-inspector-grants-head"><div><h3>Access grants</h3><p>Academic segments allowed to open this resource.</p></div><span class="rs-inspector-grants-count" data-access-grant-count></span></div><div class="rs-inspector-grants-grid" data-access-grant-cards></div><p class="rs-inspector-grants-empty" data-access-grant-empty hidden>No specific academic access segments are assigned.</p><span data-fill-text="accessSummary" data-access-grant-source hidden></span></section>
    <dl class="rs-inspector-metadata"><div><dt>Category / period</dt><dd data-fill-text="_subtitle"></dd></div><div><dt>Access</dt><dd data-fill-text="accessCount"></dd></div><div><dt>Engagement</dt><dd data-fill-text="engagementText"></dd></div><div><dt>Visibility</dt><dd data-fill-text="stateText"></dd></div></dl>
    <section class="rs-inspector-access" aria-labelledby="rs-inspector-access-title">
        <div class="rs-inspector-access-head"><div><h3 id="rs-inspector-access-title">Academic placements</h3><p>Specific university or teaching placements for this resource.</p></div><a href="/team/resource-studio/access">Manage access</a></div>
        <label>Search placements<input type="search" data-placement-search maxlength="100" placeholder="University, degree or lecturer"></label>
        <p data-placement-status role="status" aria-live="polite">Open Academic access to load placements.</p><button type="button" class="admin-secondary-button" data-placement-retry hidden>Retry</button><ul data-placement-list class="rs-inspector-placement-list"></ul>
        <div class="rs-inspector-placement-pager"><button type="button" class="admin-secondary-button" data-placement-prev disabled>Previous</button><span data-placement-page></span><button type="button" class="admin-secondary-button" data-placement-next disabled>Next</button></div>
    </section></section>` : ''}${detailsForm}<section data-p1-view="link-access">${accessForm}</section><section data-p1-view="link-settings">${statusForm + reportsForm + dangerForm}</section></div>`, footer: editFooter })}
<p class="p3-copy-status" data-p3-copy-status role="status" hidden></p><script src="/js/admin-resource-copy.js" defer></script>
</body>
</html>`;
}
