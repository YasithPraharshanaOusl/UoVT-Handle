// Tests for the resource-entry and bulk-import usability enhancements.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsvTable, normalizeCsvHeader } from '../pages/js/admin-resource-csv.js';
import { renderCoursePicker } from '../lib/resource-audience.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const page = read('pages/team/admin/submit.jsx') + read('pages/js/admin-resource-access.js');
const script = read('pages/js/admin-resource-form.js');
const importScript = read('pages/js/admin-resource-import.js');
const wizardStyles = read('pages/css/admin-resource-wizard.css');
const styles = read('pages/css/admin-calm.css');
const presetsScript = read('pages/js/admin-resource-audience-presets.js');

test('single-link entry has jump links and live readiness for each step', () => {
    assert.match(page, /aria-label="Resource form progress" data-form-progress/);
    for (const id of ['stepWhat', 'stepLink', 'stepWho', 'stepSave']) {
        assert.ok(page.includes(`['${id}'`), id);
    }
    assert.match(page, /href="#\$\{id\}"/);
    assert.match(page, /data-progress-count aria-live="polite"/);
    assert.match(script, /function stepReady\(index\)/);
    assert.match(script, /aria-current', 'step'/);
    assert.match(script, /function setStep\(index/);
    assert.match(script, /validateCurrentStep/);
    assert.match(page, /data-wizard-step="4" aria-labelledby="stepSave" hidden/);
});

test('student preview reuses the live library card renderer and provides a balanced review checklist', () => {
    const entryStyles = read('pages/css/admin-resource-entry.css');
    assert.match(page, /aria-label="Student card preview"/);
    for (const marker of ['data-student-card-preview', 'data-preview-meta', 'data-preview-audience']) {
        assert.ok(page.includes(marker), marker);
    }
    assert.match(page, /class="admin-preview-badge">STUDENT PREVIEW/);
    for (const step of ['0', '1', '2']) assert.match(page, new RegExp(`data-review-edit="${step}"`));
    const preview = read('pages/js/admin-student-card-preview.js');
    assert.match(preview, /buildSubjectCard/);
    assert.match(preview, /buildResourceItem\(link, \{ preview: true \}\)\.item/);
    assert.match(preview, /includeInvalidLinks: true/);
    assert.doesNotMatch(preview, /subject-card-picture|resource-open-icon|Helpful\?/);
    assert.match(script, /renderStudentCardPreview/);
    assert.match(script, /data-review-item/);
    assert.match(script, /data-review-edit/);
    assert.match(importScript, /renderStudentCardPreview/);
    assert.match(page, /data-resource-save-summary role="status" aria-live="polite"/);
    assert.match(page, /class="admin-review-grid"/);
    assert.match(page, /admin-review-summary/);
    assert.match(page, /data-review-item="0"/);
    assert.match(entryStyles, /max-width: 360px/);
    assert.match(wizardStyles, /grid-template-columns: minmax\(0, 360px\) minmax\(0, 1fr\)/);
    assert.match(wizardStyles, /@media \(min-width: 1200px\)\s*\{\s*\.admin-review-grid\s*\{[^}]*grid-template-columns: minmax\(0, 360px\) minmax\(0, 1fr\)/);
    assert.match(wizardStyles, /@media \(max-height: 850px\)\s*\{\s*\.admin-add-resource \.admin-resource-footer\s*\{\s*position: static/);
    assert.match(wizardStyles, /\.admin-student-dialog \[data-student-card-preview\] \.subject-card/);
    assert.match(page, /href="#stepWho" data-review-edit="0"/);
    assert.match(script, /function audienceSummary\(\)/);
    assert.equal((page.match(/data-preview-audience/g) || []).length, 1, 'Step 4 keeps one concise audience summary instead of duplicating it');
    assert.doesNotMatch(page, /data-review-readiness/);
    assert.match(page, /0 of 4 steps ready/);
    assert.match(page, /<link href="\/css\/library-cards\.css" rel="stylesheet">/);
    assert.match(read('pages/account.jsx'), /<script src="\/js\/library-card\.js" defer><\/script>/);
    assert.match(read('pages/account.jsx'), /<link href="\/css\/library-cards\.css" rel="stylesheet">/);
    assert.doesNotMatch(entryStyles, /\.admin-student-card-preview \.subject-card-picture/);
});

test('bulk import supports keyboard-accessible file selection, drag and drop, and CSV preflight', () => {
    assert.match(page, /data-upload-zone/);
    assert.match(page, /sectionTabs\('resources', importTab \? 'import' : 'single', \{\}, \{ noLoading: true \}\)/);
    assert.match(page, /id="bulkFile" type="file" name="file" accept="\.csv,\.xlsx"/);
    assert.match(page, /data-upload-feedback role="status" aria-live="polite"/);
    assert.match(importScript, /MAX_BYTES = 5 \* 1024 \* 1024/);
    assert.match(importScript, /MAX_ROWS = 2000/);
    assert.match(importScript, /parseCsvTable\(contents/);
    assert.match(importScript, /Required headers: title, label, url/);
    assert.match(importScript, /url\.protocol === 'https:'/);
    assert.match(importScript, /event\.dataTransfer\?\.files\?\.\[0\]/);
    assert.match(importScript, /item\.textContent = message/);
});

test('bulk import previews editable rows, blocks invalid or duplicate links, and supports audience presets', () => {
    for (const marker of ['data-import-stepper', 'data-preview-rows', 'data-errors-only', 'data-import-submit', 'data-audience-presets', 'data-cloud-url', 'data-paste-rows', 'data-column-mapping', 'data-replace-all', 'data-student-preview', 'data-export-errors', 'data-preview-fullscreen']) {
        assert.ok(page.includes(marker), marker);
    }
    assert.match(importScript, /Duplicate URL/);
    assert.match(importScript, /Missing title/);
    assert.match(importScript, /HTTPS URL required/);
    assert.match(importScript, /data-preview-field/);
    assert.match(presetsScript, /ullms-resource-audience-presets-v1/);
    assert.match(importScript, /pastedMatrix/);
    assert.match(importScript, /cloudExportUrl/);
    assert.match(importScript, /mappingIssues/);
    assert.match(importScript, /undoLastChange/);
    assert.match(importScript, /fetch\('\/team\/admin\/import\/preview'/);
    const server = read('server.js');
    assert.match(server, /app\.post\('\/team\/admin\/import\/preview'/);
    assert.match(server, /You do not have permission to preview resource imports/);
    assert.match(server, /tooManyRows: matrix\.length > BULK_MAX_ROWS \+ 1/);
    assert.match(server, /matrix\.length > BULK_MAX_ROWS \+ 1\) return \{ rows: \[\], tooManyRows: true \}/);
    assert.match(page, /Imports are limited to 2,000 resource rows/);
    assert.match(page, /importTab \? '<link href="\/css\/admin-resource-import\.css"/);
    assert.match(page, /<link href="\/css\/admin-resource-entry\.css" rel="stylesheet">/);
    assert.match(page, /<link href="\/css\/admin-resource-wizard\.css" rel="stylesheet">/);
    assert.match(page, /<link href="\/css\/library-cards\.css" rel="stylesheet">/);
    assert.match(page, /importTab \? '<script type="module" src="\/js\/admin-resource-import\.js"/);
    const importStyles = read('pages/css/admin-resource-import.css');
    const entryStyles = read('pages/css/admin-resource-entry.css');
    assert.doesNotMatch(importStyles, /max-height:\s*300px/);
    assert.match(importStyles, /position: sticky/);
    assert.match(importStyles, /:fullscreen/);
    assert.match(importStyles, /label\.admin-upload-zone \{[^}]*display: grid/);
    assert.match(entryStyles, /max-width: 1100px/);
    assert.match(entryStyles, /text-decoration: none/);
    assert.match(entryStyles, /\.admin-course-choices\[hidden\][\s\S]*display: none !important/);
    assert.doesNotMatch(entryStyles, /max-height:\s*300px/);
    assert.match(wizardStyles, /width: min\(1120px, 92vw\)/);
    assert.match(entryStyles, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
    assert.match(page, /data-audience-dialog/);
    assert.match(page, /data-audience-apply/);
    assert.match(page, /Search departments or degree courses/);
    assert.match(page, /data-audience-trigger="selected"/);
    assert.match(page, /data-audience-trigger="course"/);
    assert.match(page, /data-selected-course-chips/);
    assert.match(page, /data-course-filter/);
    assert.match(page, /data-selected-dept-chips/);
    assert.match(page, /data-dept-filter/);
    assert.match(page, /class="admin-resource-footer"/);
    assert.match(importStyles, /overflow-x: clip/);
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(importStyles), 'import styles use theme tokens');
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(entryStyles), 'entry styles use theme tokens');
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(wizardStyles), 'wizard styles use theme tokens');
});

test('degree-course audience picker has its own search, chips and spacious results grid', () => {
    const html = renderCoursePicker([
        { id: 1, name: 'Software Technology', code: 'ST', departmentId: 7, departmentName: 'IT', faculty: 'Information Technology', university: 'ULLMS' },
        { id: 2, name: 'Network Technology', code: 'NT', departmentId: 7, departmentName: 'IT', faculty: 'Information Technology', university: 'ULLMS' }
    ]);
    assert.match(html, /admin-course-choices" hidden/);
    assert.match(html, /data-course-filter/);
    assert.match(html, /data-selected-course-chips/);
    assert.match(html, /data-course-scroll/);
    assert.match(html, /admin-audience-grid/);
    assert.match(html, /data-course-item/);
    assert.doesNotMatch(read('pages/css/admin-resource-entry.css'), /max-height:\s*300px/);
});

test('CSV preflight parser respects quoted commas, escaped quotes, line breaks, and malformed input', () => {
    assert.deepEqual(parseCsvTable('title,label,url\r\n"Math, advanced","The ""best"" notes",https://example.test/a\r\n"Line one\nLine two",Read,https://example.test/b'), [
        ['title', 'label', 'url'],
        ['Math, advanced', 'The "best" notes', 'https://example.test/a'],
        ['Line one\nLine two', 'Read', 'https://example.test/b']
    ]);
    assert.equal(parseCsvTable('title,label,url\n"unfinished,Read,https://example.test'), null);
    assert.equal(normalizeCsvHeader(' Link_Type '), 'linktype');
});

test('new form styling stays theme-token based and adapts to narrow screens', () => {
    const uxStyles = styles.slice(styles.indexOf('.admin-resource-progress ol'), styles.indexOf('/* Degree courses under a department'));
    const entryStyles = read('pages/css/admin-resource-entry.css');
    assert.match(uxStyles, /@media \(max-width: 700px\)/);
    assert.match(entryStyles, /\.admin-add-resource \.admin-scope-choice:has\(input:checked\)/);
    assert.match(entryStyles, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(uxStyles));
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(entryStyles));
    assert.match(uxStyles, /var\(--t-surface\)/);
    assert.match(uxStyles, /var\(--t-border\)/);
});

test('single resource guidance preserves a typed label and requires the review action', () => {
    assert.match(page, /type="button" data-suggest-label hidden/);
    assert.match(script, /if \(!labelInput\.value\.trim\(\)\) labelInput\.value = suggestedLabel/);
    assert.match(script, /activeStep !== 3 \|\| event\.submitter !== saveButton/);
    assert.match(script, /!cover\.value\.trim\(\) \|\| safeAddress\(cover\.value\.trim\(\)\)/);
    assert.match(script, /for \(const preview of document\.querySelectorAll\('\[data-student-card-preview\]'\)\) renderStudentCardPreview/);
    assert.match(wizardStyles, /@container resource-entry/);
});

test('bulk preview allows remapping and keeps invalid rows away from confirmation', () => {
    assert.match(page, /type="button" data-first-issue/);
    assert.match(importScript, /state\.step === 1\) nextButton\.disabled = !fileReady \|\| !audience\.ready;/);
    assert.match(importScript, /state\.step === 2\) nextButton\.disabled = !fileReady \|\| !audience\.ready \|\| needsMapping \|\| invalid > 0/);
    assert.match(importScript, /state\.step !== 3 \|\| event\.submitter !== submit/);
    assert.match(importScript, /if \(request !== cloudRequest\) return/);
    const remap = importScript.slice(importScript.indexOf("select.addEventListener('change'"), importScript.indexOf('function showFeedback'));
    assert.match(remap, /state\.matrix\[row\.sourceRow - 1\]/);
    assert.doesNotMatch(remap, /applyMapping\(\)/);
});
