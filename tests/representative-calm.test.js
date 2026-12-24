import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RepresentativeScreens } from '../component/rep-ui.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const css = read('pages/css/representative-calm.css');
const layout = read('pages/team/representative/layout.jsx');
const script = read('pages/js/representative.js');

const rep = { status: 'approved', name: 'Riya Example', department: 'Building Services Technology', degreeCourse: 'BTech Building Services' };
const categories = [{ slug: 'lectureVideo', label: 'Lecture videos' }];
const render = (extra = {}) => RepresentativeScreens({
    rep, request: { status: 'approved' }, categories,
    degreeCourses: [{ id: 4, name: 'BTech Building Services', code: 'BST' }, { id: 5, name: 'BTech Food Tech', code: '' }],
    ...extra
});
const submission = (status, extra = {}) => ({ id: 1, title: 'Playlist 1', course: 'Materials', semester: 1, category: 'lectureVideo', status, created_at: new Date('2026-11-01'), ...extra });
const balanced = html => (html.match(/<div\b/g) || []).length === (html.match(/<\/div>/g) || []).length;

test('the calm stylesheet is token-only and loads after representative.css', () => {
    assert.equal((css.replace(/\/\*[\s\S]*?\*\//g, '').match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g) || []).length, 0, 'no raw colour');
    assert.doesNotMatch(css, /!important/);
    assert.match(layout, /representative\.css" rel="stylesheet"><link href="\/css\/representative-calm\.css" rel="stylesheet">/);
    const baseline = JSON.parse(read('tests/css-colour-baseline.json'));
    assert.equal(baseline['representative-calm.css'], 0);
});

test('a radio or checkbox inside a choice card can no longer be stretched by the text-box rules', () => {
    // The bug: `.rep-form input` (full width, 47 px tall) and `.rep-form label > input` (a whole row) caught the radios.
    assert.match(css, /\.rep-form \.rep-choice > input\[type="radio"\], \.rep-form \.rep-choice > input\[type="checkbox"\] \{[^}]*flex: 0 0 22px; width: 22px;[^}]*height: 22px; min-height: 22px;[^}]*appearance: none;/);
    assert.match(css, /\.rep-form \.rep-choice \{[^}]*flex-wrap: nowrap;/);
    // The text-box polish skips radios and checkboxes.
    assert.match(css, /\.rep-form input:not\(\[type="radio"\]\):not\(\[type="checkbox"\]\)/);
    // The selected card is marked, and the keyboard focus ring is visible.
    assert.match(css, /\.rep-choice:has\(input:checked\)/);
    assert.match(css, /\.rep-choice > input:focus-visible \{ outline: 3px solid/);
});

test('both forms are three clear steps and keep every field name the script and the API use', () => {
    const html = render();
    assert.equal((html.match(/class="rep-step" role="group" aria-label="Step 1:/g) || []).length, 2);
    assert.equal((html.match(/aria-label="Step 2:/g) || []).length, 2);
    assert.equal((html.match(/aria-label="Step 3:/g) || []).length, 2);
    for (const name of ['category', 'semester', 'course', 'linkType', 'title', 'url', 'audienceMode', 'degreeCourseIds', 'note', 'links']) {
        assert.ok(html.includes(`name="${name}"`), `field ${name} is still there`);
    }
    assert.ok(balanced(html), 'every <div> is closed');
    // Who should see it is the third step of each form, and the choice cards sit inside it.
    for (const form of html.split('data-form="').slice(1)) {
        const step3 = form.slice(form.indexOf('aria-label="Step 3:'));
        assert.match(step3, /^[^]*?<fieldset class="rep-audience">/);
        assert.ok(step3.indexOf('name="audienceMode"') < step3.indexOf('name="note"'));
    }
});

test('the dashboard starts with what needs the representative, and says so when nothing does', () => {
    const busy = render({ dashboard: { pending_count: 2, unread_count: 1 }, submissions: [submission('rejected'), submission('pending', { id: 2 })] });
    assert.match(busy, /<section class="rep-focus" aria-labelledby="rep-focus-title"><h2 id="rep-focus-title">What needs you today<\/h2><ul class="rep-focus-list">/);
    assert.match(busy, /href="\/team\/representative\/chat"><b>1<\/b><span>New message from the admin/);
    assert.match(busy, /data-view="send" data-send-open="mine" data-mine-start="rejected"><b>1<\/b><span>Link needs changes/);
    assert.match(busy, /<b>2<\/b><span>Links are under review<small>Nothing to do/);
    assert.match(busy, /id="rep-recent" tabindex="-1"/);
    const calm = render({ dashboard: { pending_count: 0, unread_count: 0 }, submissions: [submission('approved')] });
    assert.match(calm, /You are all caught up\. Nothing needs you right now\./);
    assert.doesNotMatch(calm, /rep-focus-list/);
    assert.ok(busy.indexOf('rep-focus') < busy.indexOf('rep-dept-banner'), 'the strip comes before the department banner');
});

test('a rejected link says why, with the admin note escaped, and has its own chip', () => {
    const html = render({ submissions: [submission('rejected', { admin_note: '<script>x()</script> Make it unlisted' }), submission('rejected', { id: 2, admin_note: '   ' }), submission('approved', { id: 3 }), submission('pending', { id: 4 })] });
    assert.match(html, /<span class="rep-status rejected"><i><\/i>Needs changes<\/span>/);
    assert.match(html, /<span class="rep-status approved"><i><\/i>Published<\/span>/);
    assert.match(html, /<span class="rep-status pending"><i><\/i>Under review<\/span>/);
    assert.ok(html.includes('Admin note: &lt;script&gt;x()&lt;/script&gt; Make it unlisted'));
    assert.ok(!html.includes('<script>x()'));
    assert.match(html, /Please check the link and send it again\./, 'an empty note still tells what to do');
    assert.equal((html.match(/Admin note:/g) || []).length, 1, 'an approved or waiting link shows no note');
    assert.match(css, /\.rep-status\.rejected \{/);
});

test('the empty calendar placeholder is gone, the little wins are folded, the quote no longer moves by itself', () => {
    const html = render();
    assert.doesNotMatch(html, /No lecture dates are connected yet|rep-calendar/);
    assert.match(html, /<details class="rep-panel rep-badges rep-wins"><summary>/);
    assert.match(html, /<span class="rep-wins-count">0 of 3 earned<\/span>/);
    assert.match(render({ dashboard: { students_helped: 120, representative_video_count: 30 } }), /2 of 3 earned/);
    assert.match(html, /<p class="rep-daily-note" data-quote>/);
    assert.doesNotMatch(script, /setInterval\(updateQuote|updateQuote/);
    assert.match(script, /\[data-jump\]/);
    assert.match(script, /scrollIntoView\(\{ behavior: matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches \? 'auto' : 'smooth'/);
});

test('the submissions table lets the status column keep its room', () => {
    assert.match(css, /\.rep-table \{ table-layout: fixed; \}/);
    assert.match(css, /\.rep-table th:nth-child\(3\) \{ width: 156px; \}/);
    assert.match(css, /\.rep-course-name strong, \.rep-course-name small \{ white-space: normal;/);
    const html = render({ submissions: [submission('pending')] });
    assert.equal((html.match(/<table\b/g) || []).length, 1, 'still one table (the accessibility test counts it)');
});

