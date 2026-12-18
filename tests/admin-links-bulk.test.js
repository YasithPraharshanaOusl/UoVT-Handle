// Tests for: the page and the save of "change who sees many links at once" (lib/admin-links-bulk.js, lib/admin-links-bulk-action.js,
// the links page, the settings route, pages/js/admin-bulk-audience.js, the bulk field of admin-shell.js). No database: a fake store.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderLinksPage } from '../lib/admin-links-page.js';
import { placeChoices, placeNames, renderBulkDrawer, renderMatchingNotes, rowCheck, BULK_DRAWER_ID } from '../lib/admin-links-bulk.js';
import { runBulkAudienceAction } from '../lib/admin-links-bulk-action.js';
import { AudienceChangeError, MAX_BULK_RESOURCES, BULK_AUDIENCE_ACTION } from '../lib/resource-audience-change.js';
import { auditEntryFor } from '../lib/admin-audit.js';
import { resolveAudienceFilter } from '../lib/resource-audience-filter.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

const university = { id: 1, name: 'Home <University>', active: true };
const faculty = { id: 2, name: 'Technology', active: true, university_id: 1, university: 'Home <University>', university_active: true };
const department = { id: 3, name: 'Mathematics', active: true, faculty_id: 2, faculty: 'Technology', faculty_active: true, university_id: 1, university: 'Home <University>', university_active: true };
const closed = { ...department, id: 4, name: 'Closed dept', active: false };
const courseRows = [
    { id: 30, department_id: 3, name: 'BSc Maths', active: true, sort_order: 1 },
    { id: 31, department_id: 3, name: 'BSc Statistics', active: true, sort_order: 2 },
    { id: 32, department_id: 3, name: 'Old degree', active: false, sort_order: 3 },
    { id: 40, department_id: 4, name: 'Closed degree', active: true, sort_order: 1 },
    { id: 50, department_id: 999, name: 'Orphan', active: true, sort_order: 1 }
];
const pickable = [
    { id: 30, name: 'BSc Maths', departmentName: 'Mathematics', faculty: 'Technology', university: 'Home <University>' },
    { id: 31, name: 'BSc Statistics', departmentName: 'Mathematics', faculty: 'Technology', university: 'Home <University>' }
];
const organisation = { universities: [university], faculties: [faculty], departments: [department, closed], degreeRows: courseRows, pickableCourses: pickable };

test('the places an admin can pick: everything for "from" (hidden ones marked), only usable places for "to"', () => {
    const choices = placeChoices(organisation);
    assert.deepEqual(choices.from.departmentIds.map(item => [item.id, item.hidden]), [['4', true], ['3', false]], 'sorted by faculty and university, then by name');
    assert.ok(choices.from.departmentIds.some(item => item.id === '4' && item.hidden), 'a switched-off department can still be taken away');
    assert.ok(!choices.to.departmentIds.some(item => item.id === '4'), 'but not chosen as a target');
    assert.deepEqual(choices.from.degreeCourseIds.map(item => item.id).sort(), ['30', '31', '32', '40'], 'a degree without a department is not offered');
    assert.ok(choices.from.degreeCourseIds.find(item => item.id === '32').hidden);
    assert.deepEqual(choices.to.degreeCourseIds.map(item => item.id), ['30', '31'], 'targets are the pickable degrees only');
    assert.equal(choices.to.degreeCourseIds[0].name, 'Mathematics → BSc Maths');
    assert.deepEqual(placeNames(choices).degreeCourseIds['30'], 'Mathematics → BSc Maths');
    assert.equal(placeNames(choices).universityIds['1'], 'Home <University>');
});

test('a tick box starts every row, named after the link', () => {
    const html = rowCheck({ id: 12, subject_title: 'Maths <b>' });
    assert.match(html, /<input type="checkbox" data-bulk-row value="12" aria-label="Select Maths &lt;b&gt;">/);
});

test('the "select all N matching" note offers the button up to the limit and explains beyond it', () => {
    const fine = renderMatchingNotes({ onPage: 25, total: 87 });
    assert.match(fine, /All 25 on this page are selected\. <button type="button" class="am-link-button">Select all 87 matching links<\/button>/);
    assert.match(fine, /data-bulk-undo-matching hidden>All 87 matching links are selected/);
    const tooMany = renderMatchingNotes({ onPage: 25, total: MAX_BULK_RESOURCES + 1 });
    assert.doesNotMatch(tooMany.split('data-bulk-undo-matching')[0], /<button/);
    assert.match(tooMany, /2,001 links match this list\. Narrow it to 2,000 or fewer/);
});

test('the side panel: the four changes, the pickers, the field names the server reads, and the list\'s own filters', () => {
    const choices = placeChoices(organisation);
    const html = renderBulkDrawer({ base: '/team/admin/links', hidden: '<input type="hidden" name="resourceSearch" value="maths">', choices, place: { level: 'department', id: '3' }, total: 87 });
    assert.match(html, new RegExp(`id="${BULK_DRAWER_ID}"`));
    assert.match(html, /<form class="am-form" id="bulk-audience-form" method="POST" action="\/team\/admin\/links" data-bulk-form data-bulk-field="resourceIds" data-bulk-audience>/);
    assert.match(html, new RegExp(`name="action" value="${BULK_AUDIENCE_ACTION}"`));
    assert.match(html, /name="resourceSearch" value="maths"/, 'the page comes back with the same list');
    assert.match(html, /name="selectMatching" value="" data-bulk-matching-input/);
    assert.match(html, /name="expectedTotal" value="87"/);
    for (const kind of ['move', 'add', 'remove', 'replace']) assert.match(html, new RegExp(`name="change" value="${kind}"`));
    assert.match(html, /name="change" value="move" checked/, 'Move is the first and the default choice');
    for (const side of ['from', 'to']) {
        for (const field of ['UniversityIds', 'FacultyIds', 'DepartmentIds', 'DegreeCourseIds']) assert.match(html, new RegExp(`name="${side}${field}"`), side + field);
    }
    for (const mode of ['public', 'admin', 'selected']) assert.match(html, new RegExp(`name="replaceMode" value="${mode}"`));
    // the department the list is filtered to starts ticked under From, and nothing is ticked under To
    assert.match(html, /name="fromDepartmentIds" value="3" data-label="Mathematics" data-kind="department" checked/);
    assert.doesNotMatch(html, /name="toDepartmentIds"[^>]* checked/);
    assert.match(html, /data-label="Mathematics → BSc Maths" data-kind="degree"/);
    assert.match(html, /\(hidden\)/, 'a switched-off place is marked under From');
    assert.ok(!html.includes('Home <University>'), 'names are escaped');
    assert.match(html, /data-show-for="move remove"/);
    assert.match(html, /data-show-for="move add replace" data-needs-places/);
    assert.match(html, /shown only to students who have chosen that degree/, 'moving links to a degree warns about students who have not chosen one');
    assert.match(html, /form="bulk-audience-form"><span>Change <span data-bulk-apply-count>0 links<\/span><\/span>/, 'the button sits in the panel footer and sends the form');
});

test('nothing starts ticked when the list is not filtered to a place, and a department without several degrees says so', () => {
    const choices = placeChoices({ ...organisation, pickableCourses: [] });
    const html = renderBulkDrawer({ base: '/team/admin/links', hidden: '', choices, place: null, total: 3 });
    assert.doesNotMatch(html, /name="fromDepartmentIds"[^>]* checked/);
    assert.match(html, /only departments with two or more degrees/);
    assert.doesNotMatch(html, /shown only to students who have chosen that degree/, 'no degree to pick, no note about degrees');
});

const link = { id: 9, category: 'pastPaper', semester: 2, subject_title: 'Maths', link_type: 'drive', link_label: 'Paper', link_url: 'https://example.com/a', active: true, visible_to_all_departments: false, department_ids: [3], department_names: ['Home → Technology → Mathematics'], degree_course_ids: [] };
const pageCtx = (extra = {}) => ({
    categories: [], resources: [link], departments: [department], pickableCourses: pickable, universities: [university], faculties: [faculty], degreeRows: courseRows, base: '/team/admin/links',
    filters: { search: '', visibility: 'all', status: 'all', category: '', batch: '', batchChoices: { batches: [], withoutBatch: 0 }, semester: '', page: 1, pageSize: 25, total: 1, pageCount: 1,
        audience: resolveAudienceFilter({ universities: [university], faculties: [faculty], departments: [department], courses: pickable }, { department: '3' }) },
    message: '', messageType: 'success', editId: null, ...extra
});

test('the links page: every row can be ticked, the bar and the panel are there, and the script is loaded', () => {
    const html = renderLinksPage(pageCtx());
    assert.match(html, /<div data-bulk data-bulk-total="1">/);
    assert.equal((html.match(/data-bulk-row/g) || []).length, 1);
    assert.match(html, /<input type="checkbox" data-bulk-all>/);
    assert.match(html, /data-bulk-bar role="region" aria-label="Actions for the selected links"/);
    assert.match(html, new RegExp(`data-drawer-open="${BULK_DRAWER_ID}"`));
    assert.match(html, /<script src="\/js\/admin-bulk-audience\.js" defer><\/script>/);
    assert.match(html, /name="fromDepartmentIds" value="3"[^>]* checked/, 'filtered to Mathematics: it starts ticked under From');
    // the panel sits inside the ticking area, so the form gets the ticked links
    const area = html.slice(html.indexOf('<div data-bulk '));
    assert.ok(area.indexOf('id="bulk-audience-form"') > 0 && area.indexOf('id="bulk-audience-form"') < area.indexOf('id="link-drawer"'));
    // the one-link panel is still there
    assert.match(html, /id="link-drawer"/);
    assert.match(html, /name="action" value="update-visibility"/);
});

test('an empty list has nothing to tick and no panel', () => {
    const html = renderLinksPage(pageCtx({ resources: [], filters: { ...pageCtx().filters, total: 0 } }));
    assert.doesNotMatch(html, /data-bulk-row/);
    assert.doesNotMatch(html, /bulk-audience-form/);
});

// ---- the save ----
function fakeStore({ matching = [1, 2, 3], counts = {}, fail = null } = {}) {
    const calls = { ids: [], change: [] };
    return {
        calls,
        async getAdminResourceIds(filter) { calls.ids.push(filter); return matching; },
        async changeResourceAudience(ids, change) {
            calls.change.push({ ids, change });
            if (fail) throw fail;
            return { changed: ids.length, same: 0, notSelected: 0, notInFrom: 0, wouldBeEmpty: 0, missing: 0, ...counts };
        }
    };
}
const move = { change: 'move', fromDepartmentIds: ['3'], toDegreeCourseIds: ['30'] };
const names = { departmentIds: { 3: 'Mathematics' }, degreeCourseIds: { 30: 'Mathematics → BSc Maths' } };

test('the ticked links are changed and the answer says what happened', async () => {
    const store = fakeStore();
    const done = await runBulkAudienceAction(store, { ...move, resourceIds: ['7', '8', '8'] }, { names });
    assert.equal(done.messageType, 'success');
    assert.match(done.message, /^2 links moved from Mathematics \(department\) to Mathematics → BSc Maths \(degree\)\./);
    assert.deepEqual(store.calls.change[0].ids, [7, 8]);
    assert.equal(store.calls.change[0].change.kind, 'move');
    assert.equal(store.calls.ids.length, 0, 'the filter is not used for ticked links');
});

test('"select all N matching" asks the store for the links the list matches, with the list\'s own filters', async () => {
    const store = fakeStore({ matching: [4, 5, 6] });
    const filter = { query: 'maths', visibility: 'selected', audience: { level: 'department', id: '3' } };
    const done = await runBulkAudienceAction(store, { ...move, selectMatching: '1', expectedTotal: '3' }, { names, matchFilter: filter });
    assert.equal(done.messageType, 'success');
    assert.deepEqual(store.calls.ids[0], filter);
    assert.deepEqual(store.calls.change[0].ids, [4, 5, 6]);
});

test('if the list is not the one the admin saw, nothing is changed', async () => {
    const store = fakeStore({ matching: [4, 5, 6, 7] });
    const done = await runBulkAudienceAction(store, { ...move, selectMatching: '1', expectedTotal: '3' }, { names });
    assert.equal(done.messageType, 'error');
    assert.match(done.message, /it showed 3 links and now matches 4 links\. Nothing was changed/);
    assert.equal(store.calls.change.length, 0);
});

test('more links than the limit are refused with the way out', async () => {
    const store = fakeStore({ matching: Array.from({ length: MAX_BULK_RESOURCES + 1 }, (_, index) => index + 1) });
    const many = await runBulkAudienceAction(store, { ...move, selectMatching: '1' }, { names });
    assert.match(many.message, /More than 2,000 links match this list\. Narrow it/);
    const ticked = await runBulkAudienceAction(fakeStore(), { ...move, resourceIds: Array.from({ length: MAX_BULK_RESOURCES + 1 }, (_, index) => String(index + 1)) }, { names });
    assert.match(ticked.message, /up to 2,000 links at a time/);
    assert.equal(store.calls.change.length, 0);
});

test('a bad request never reaches the database', async () => {
    const store = fakeStore();
    for (const body of [{}, { change: 'move' }, { ...move, resourceIds: [] }, { ...move, resourceIds: ['7', 'x'] }, { change: 'delete', resourceIds: ['7'] }]) {
        const done = await runBulkAudienceAction(store, body, {});
        assert.equal(done.messageType, 'error', JSON.stringify(body));
    }
    assert.equal(store.calls.change.length, 0);
    assert.equal((await runBulkAudienceAction(store, { ...move, resourceIds: [] }, {})).message, 'Tick at least one link first.');
});

test('a problem the admin can fix is shown as it is; any other failure is not', async () => {
    const known = await runBulkAudienceAction(fakeStore({ fail: new AudienceChangeError('One or more selected degree courses are not active.') }), { ...move, resourceIds: ['7'] }, { names });
    assert.deepEqual(known, { message: 'One or more selected degree courses are not active.', messageType: 'error' });
    const originalError = console.error;
    const logged = [];
    console.error = (...args) => logged.push(args);
    try {
        const unknown = await runBulkAudienceAction(fakeStore({ fail: new Error('connection to 10.0.0.5 refused') }), { ...move, resourceIds: ['7'] }, { names });
        assert.equal(unknown.messageType, 'error');
        assert.ok(!unknown.message.includes('10.0.0.5'), 'server details are not shown to the admin');
        assert.match(unknown.message, /No link was changed/);
        assert.equal(logged.length, 1);
    } finally { console.error = originalError; }
});

test('when no link needed the change the answer is an error colour with the reasons', async () => {
    const done = await runBulkAudienceAction(fakeStore({ counts: { changed: 0, notInFrom: 2 } }), { ...move, resourceIds: ['7', '8'] }, { names });
    assert.equal(done.messageType, 'error');
    assert.match(done.message, /^No link was changed\. Left as they were: 2 links are not set for Mathematics \(department\)/);
});

test('the change is written to the admin audit log', () => {
    const entry = auditEntryFor('settings', { action: BULK_AUDIENCE_ACTION }, { messageType: 'success', message: '37 links moved from Mathematics (department) to BSc Maths (degree).' });
    assert.equal(entry.eventType, 'resource_bulk_audience_changed');
    assert.match(entry.detail, /^37 links moved/);
    assert.equal(auditEntryFor('settings', { action: BULK_AUDIENCE_ACTION }, { messageType: 'error', message: 'x' }), null, 'a change that did not happen is not logged');
});

test('the settings route runs the change after the filters are known, and logs it once', () => {
    const route = read('pages/team/admin/settings.jsx').replace(/\r\n/g, '\n');
    assert.match(route, /const bulkAudience = req\.method === 'POST' && req\.body\?\.action === BULK_AUDIENCE_ACTION;/);
    assert.match(route, /!bulkAudience\) await recordAdminAudit/, 'the general audit line skips it');
    assert.match(route, /runBulkAudienceAction\(store, req\.body, \{ names: placeNames\(placeChoice\), matchFilter: resourceFilter \}\)/);
    const bulkAt = route.lastIndexOf('if (bulkAudience) {'); // (the first one is the placeholder in the POST block above)
    assert.ok(bulkAt > route.indexOf('const audienceFilter'), 'after the place filter is resolved');
    assert.ok(bulkAt < route.indexOf('const resourceData'), 'before the list is read, so the page shows the new audience');
    assert.match(route, /admin\.settings\.manage/, 'the same permission as the other link changes');
});

test('the panel script shows the right parts, asks the last question and sends nothing hidden', () => {
    const script = read('pages/js/admin-bulk-audience.js');
    assert.match(script, /form\[data-bulk-audience\]/);
    assert.match(script, /field\.disabled = !show/, 'what is hidden is not sent');
    assert.match(script, /form\.dataset\.confirm = describe\(\)/, 'the sentence is the last question');
    assert.match(script, /event\.key === 'Enter'/, 'Enter in a search box does not send the form');
    assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|document\.write/);
    for (const text of ['Tick the places the links are set for now (From)', 'Tick the places to move the links to (To)', 'Tick at least one link first.']) assert.ok(script.includes(text), text);
});

test('the ticking script copies the ticked rows under the field the form names', () => {
    const shell = read('pages/js/admin-shell.js');
    assert.match(shell, /input\.name = form\.dataset\.bulkField \|\| 'usernames'/);
    // the Students page does not name a field, so it keeps sending `usernames`
    assert.doesNotMatch(read('pages/team/admin/users.jsx'), /data-bulk-field/);
});

test('the new files stay small and use design tokens only', () => {
    for (const file of ['lib/resource-audience-change.js', 'lib/resource-audience-store.js', 'lib/admin-links-bulk.js', 'lib/admin-links-bulk-action.js', 'pages/js/admin-bulk-audience.js']) {
        assert.ok(read(file).split('\n').length < 400, file);
    }
    const css = read('pages/css/admin-modern.css');
    const block = css.slice(css.indexOf('Change who sees many links at once'));
    assert.doesNotMatch(block.replace(/var\(--[a-z-]+, #[0-9a-f]{3,8}\)/gi, ''), /#[0-9a-f]{3,8}\b/i, 'no colour of its own');
});
