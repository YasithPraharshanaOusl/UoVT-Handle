// The "change many links at once" part of the admin's Resource links page: a tick box on every row, the "select all N matching" notes,
// the bar that appears when links are ticked, and the side panel where the admin says what to do (Move, Add, Remove, Replace) and picks
// universities, faculties, departments and degrees. The behaviour is in pages/js/admin-bulk-audience.js (and the ticking in admin-shell.js);
// the save is in lib/admin-links-bulk-action.js. This file only draws.
import { escapeHtml } from './html.js';
import { icon } from './admin-ui.js';
import { drawer } from './admin-sections.js';
import { PLACE_KINDS, BULK_AUDIENCE_ACTION, MAX_BULK_RESOURCES } from './resource-audience-change.js';

export const BULK_DRAWER_ID = 'bulk-audience-drawer';
const live = item => item.active !== false && item.faculty_active !== false && item.university_active !== false;
const byText = (a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label);

/**
 * The places an admin can tick, for the list the links are set for NOW (`from`: everything, hidden ones marked) and for the list they
 * get (`to`: only what students can really be placed in: switched on, and a degree only where its department has two or more).
 * Each item: { id, label (the words in the list), name (the words in the sentence), group, hidden }.
 */
export function placeChoices({ universities = [], faculties = [], departments = [], degreeRows = [], pickableCourses = [] } = {}) {
    const departmentById = new Map(departments.map(department => [String(department.id), department]));
    const all = {
        universityIds: universities.map(item => ({ id: String(item.id), label: item.name, name: item.name, group: '', hidden: item.active === false })),
        facultyIds: faculties.map(item => ({ id: String(item.id), label: item.name, name: item.name, group: item.university || '', hidden: !(item.active !== false && item.university_active !== false) })),
        departmentIds: departments.map(item => ({ id: String(item.id), label: item.name, name: item.name, group: [item.faculty, item.university].filter(Boolean).join(' · '), hidden: !live(item) })),
        degreeCourseIds: degreeRows.flatMap(row => {
            const department = departmentById.get(String(row.department_id));
            if (!department) return [];
            return [{ id: String(row.id), label: row.name, name: `${department.name} → ${row.name}`, group: [department.name, department.faculty, department.university].filter(Boolean).join(' · '), hidden: row.active === false || !live(department) }];
        })
    };
    const usable = {
        universityIds: all.universityIds.filter(item => !item.hidden),
        facultyIds: all.facultyIds.filter(item => !item.hidden),
        departmentIds: all.departmentIds.filter(item => !item.hidden),
        degreeCourseIds: pickableCourses.map(course => ({ id: String(course.id), label: course.name, name: `${course.departmentName} → ${course.name}`, group: [course.departmentName, course.faculty, course.university].filter(Boolean).join(' · '), hidden: false }))
    };
    const sorted = lists => Object.fromEntries(Object.entries(lists).map(([key, list]) => [key, [...list].sort(byText)]));
    return { from: sorted(all), to: sorted(usable) };
}

/** The names used in the sentence the admin reads after a change: { universityIds: { id: name }, ... } (see summarizeChange). */
export function placeNames(choices) {
    return Object.fromEntries(PLACE_KINDS.map(kind => [kind.key, Object.fromEntries((choices.from[kind.key] || []).map(item => [item.id, item.name]))]));
}

/** The tick box at the start of a row. */
export function rowCheck(resource) {
    return `<label class="am-pick"><input type="checkbox" data-bulk-row value="${escapeHtml(String(resource.id))}" aria-label="Select ${escapeHtml(resource.subject_title)}"></label>`;
}

/** One list of places (universities, faculties, departments or degrees) with a search box. `ticked` is a Set of ids that start ticked. */
function kindList(prefix, kind, items, ticked, open) {
    const heading = kind.many.charAt(0).toUpperCase() + kind.many.slice(1);
    // A degree can be picked only where its department has two or more (a department with one degree is the degree: pick the department).
    if (!items.length) return `<details class="am-places-kind" data-places-kind="${kind.key}"><summary>${escapeHtml(heading)} <span class="am-hint" data-places-count>${kind.key === 'degreeCourseIds' ? 'only departments with two or more degrees' : 'none set up'}</span></summary></details>`;
    const searchable = items.length > 8;
    return `<details class="am-places-kind" data-places-kind="${kind.key}"${open ? ' open' : ''}>
        <summary>${escapeHtml(heading)} <span class="am-hint" data-places-count>${ticked.size ? `${ticked.size} ticked` : `${items.length}`}</span></summary>
        <div class="am-places-tools">${searchable ? `<input type="search" data-places-search placeholder="Search ${escapeHtml(kind.many)}" aria-label="Search ${escapeHtml(kind.many)}" autocomplete="off">` : ''}
            <button type="button" class="am-link-button" data-places-all>Tick or untick all shown</button></div>
        <div class="am-places-list">${items.map(item => `<label class="am-picker-item" data-places-item data-text="${escapeHtml(`${item.label} ${item.group}`.toLowerCase())}"><input type="checkbox" name="${prefix}${kind.field}" value="${escapeHtml(item.id)}" data-label="${escapeHtml(item.name)}" data-kind="${escapeHtml(kind.one)}"${ticked.has(item.id) ? ' checked' : ''}><span>${escapeHtml(item.label)}${item.hidden ? ' <small>(hidden)</small>' : ''}${item.group ? ` <small>${escapeHtml(item.group)}</small>` : ''}</span></label>`).join('')}</div>
    </details>`;
}

/** The four lists of one side of the change. `prefix` is 'from' or 'to'; `preticked` is { universityIds: [...], ... }; `lead` is the kind that starts open. */
function placePicker(prefix, items, preticked, lead) {
    const ticks = kind => new Set((preticked?.[kind.key] || []).map(String));
    const anyTicked = PLACE_KINDS.some(kind => ticks(kind).size);
    return `<div class="am-places" data-places="${prefix}">${PLACE_KINDS.map(kind => kindList(prefix, kind, items[kind.key] || [], ticks(kind), anyTicked ? ticks(kind).size > 0 : kind.key === lead)).join('')}
        <p class="am-places-chosen" data-places-chosen aria-live="polite"></p></div>`;
}

const KIND_CARDS = [
    ['move', 'Move to other places', 'Links set for the places you pick under From are set for the places under To instead. A link that is not set for a From place stays as it is.'],
    ['add', 'Also show to more places', 'Keep who sees each link now, and add the places you pick under To.'],
    ['remove', 'Stop showing to some places', 'Take the places you pick under From away. A link that would be left with nobody able to see it stays as it is.'],
    ['replace', 'Replace who sees them', 'Forget the current audience and use only what you choose below.']
];

/**
 * The bar that appears at the bottom when links are ticked, with the button that opens the side panel.
 */
export function renderBulkBar() {
    return `<div class="am-bulkbar" data-bulk-bar role="region" aria-label="Actions for the selected links">
            <strong data-bulk-count>0 selected</strong>
            <button type="button" class="admin-button" data-drawer-open="${BULK_DRAWER_ID}">${icon('edit', 15)}<span>Change who sees them…</span></button>
            <button type="button" class="am-link-button" data-bulk-clear>Clear</button>
        </div>`;
}

/** The two notes above the list: "all on this page are selected, select all N" and "all N are selected". */
export function renderMatchingNotes({ onPage, total }) {
    const tooMany = total > MAX_BULK_RESOURCES;
    return `<div class="am-matching" data-bulk-matching hidden>All ${onPage.toLocaleString('en-GB')} on this page are selected. ${tooMany
        ? `${total.toLocaleString('en-GB')} links match this list. Narrow it to ${MAX_BULK_RESOURCES.toLocaleString('en-GB')} or fewer (for example choose a category or a period) to change them all at once.`
        : `<button type="button" class="am-link-button">Select all ${total.toLocaleString('en-GB')} matching links</button>`}</div>
        <div class="am-matching" data-bulk-undo-matching hidden>All ${total.toLocaleString('en-GB')} matching links are selected. <button type="button" class="am-link-button" data-bulk-clear>Clear selection</button></div>`;
}

/**
 * The side panel. `hidden` is the page's hidden filter fields (so the page comes back with the same list), `base` the page's address,
 * `choices` from placeChoices, `place` the place the list is filtered to ({ level, id }) which starts ticked under From.
 */
export function renderBulkDrawer({ base, hidden, choices, place, total }) {
    const from = { universityIds: [], facultyIds: [], departmentIds: [], degreeCourseIds: [] };
    const keyOf = { university: 'universityIds', faculty: 'facultyIds', department: 'departmentIds', course: 'degreeCourseIds' }[place?.level];
    if (keyOf && place?.id) from[keyOf] = [String(place.id)];
    const toLead = (choices.to.degreeCourseIds || []).length ? 'degreeCourseIds' : 'departmentIds';
    const cards = KIND_CARDS.map(([value, title, text], index) => `<label class="am-choice-card"><input type="radio" name="change" value="${value}"${index === 0 ? ' checked' : ''}><span><b>${escapeHtml(title)}</b><small>${escapeHtml(text)}</small></span></label>`).join('');
    // the one thing an admin moving department links to a degree can forget: students who have not chosen their degree
    const degreeNote = (choices.to.degreeCourseIds || []).length
        ? '<p class="am-hint">A link set for a degree is shown only to students who have chosen that degree. A student who has not chosen a degree yet does not see it.</p>' : '';
    const body = `<form class="am-form" id="bulk-audience-form" method="POST" action="${escapeHtml(base)}" data-bulk-form data-bulk-field="resourceIds" data-bulk-audience>
            <input type="hidden" name="action" value="${BULK_AUDIENCE_ACTION}">${hidden}
            <input type="hidden" name="selectMatching" value="" data-bulk-matching-input><input type="hidden" name="expectedTotal" value="${Number(total) || 0}">
            <p class="am-hint" data-bulk-intro>Nothing is changed until you press the button at the bottom.</p>
            <fieldset class="am-change-kinds"><legend class="am-section-title">What do you want to do?</legend>${cards}</fieldset>
            <fieldset class="am-places-panel" data-show-for="move remove">
                <legend class="am-section-title" data-places-title data-move-text="From: the places the links are set for now" data-remove-text="Stop showing the links to">From</legend>
                ${placePicker('from', choices.from, from, keyOf || 'departmentIds')}
            </fieldset>
            <fieldset class="am-replace-modes" data-show-for="replace"><legend class="am-section-title">Who sees them afterwards?</legend>
                <label class="am-choice-line"><input type="radio" name="replaceMode" value="public" checked><span>Everyone <small>every registered student, including other universities</small></span></label>
                <label class="am-choice-line"><input type="radio" name="replaceMode" value="admin"><span>Only admin <small>hidden from students</small></span></label>
                <label class="am-choice-line"><input type="radio" name="replaceMode" value="selected"><span>These places <small>pick them below</small></span></label>
            </fieldset>
            <fieldset class="am-places-panel" data-show-for="move add replace" data-needs-places>
                <legend class="am-section-title" data-places-title data-move-text="To: the places they are set for instead" data-add-text="Also show the links to" data-replace-text="Only these places see the links">To</legend>
                ${placePicker('to', choices.to, null, toLead)}${degreeNote}
            </fieldset>
            <p class="am-bulk-summary" data-bulk-summary aria-live="polite"></p>
            <p class="am-picker-summary is-error" data-bulk-error role="alert" hidden></p>
        </form>`;
    const footer = `<button type="button" class="admin-secondary-button" data-drawer-close>Close</button>
        <button class="admin-button" type="submit" form="bulk-audience-form"><span>Change <span data-bulk-apply-count>0 links</span></span></button>`;
    return drawer({ id: BULK_DRAWER_ID, title: 'Change who sees these links', subtitle: 'Choose what to do, then the places.', body, footer, wide: true });
}
