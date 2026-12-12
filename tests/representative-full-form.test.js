// A representative adds a learning resource with the same details as the admin's form, so the admin gets complete information.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseRepresentativeSubmissions, resourceLinkProblem } from '../api/representative.js';
import { departmentCourseChoices, guessLinkType } from '../lib/representative-form.js';

const context = { categories: ['lectureVideo', 'notes'], courseIds: [4, 5] };
const full = { category: 'notes', course: 'Mathematics for IT (IT1101)', semester: '0', linkType: 'telegram', title: 'Telegram group', url: 'https://t.me/maths', note: '' };

test('the full form carries category, any period, link type, label and audience', () => {
    assert.deepEqual(parseRepresentativeSubmissions(full, context).entries, [{
        title: 'Telegram group', course: 'Mathematics for IT (IT1101)', semester: 0, url: 'https://t.me/maths', note: '',
        category: 'notes', linkType: 'telegram', audienceMode: 'own', degreeCourseIds: [], batch: null
    }]);
    assert.equal(parseRepresentativeSubmissions({ ...full, semester: 'Pre-acd' }, context).entries[0].semester, 9);
    assert.equal(parseRepresentativeSubmissions({ ...full, audienceMode: 'public' }, context).entries[0].audienceMode, 'public');
});

test('the batch is optional, trimmed, and a wrong one is named', () => {
    assert.equal(parseRepresentativeSubmissions({ ...full, batch: ' 20/21 ' }, context).entries[0].batch, '20/21');
    assert.equal(parseRepresentativeSubmissions({ ...full, batch: '' }, context).entries[0].batch, null);
    assert.match(parseRepresentativeSubmissions({ ...full, batch: '<b>24</b>' }, context).error, /batch/i);
    const bundle = parseRepresentativeSubmissions({ ...full, batch: '24', mode: 'bulk', title: undefined, links: 'https://youtu.be/a\nhttps://youtu.be/b' }, context);
    assert.deepEqual(bundle.entries.map(entry => entry.batch), ['24', '24'], 'a bundle shares one batch');
});

test('any secure link is accepted, plain http is not, and every wrong field is named', () => {
    assert.equal(resourceLinkProblem('https://example.com/notes'), '');
    assert.match(resourceLinkProblem('http://example.com'), /https:\/\//);
    assert.match(resourceLinkProblem(''), /Paste the full link/);
    assert.equal(parseRepresentativeSubmissions({ ...full, url: 'https://example.com/x' }, context).error, undefined);
    assert.equal(
        parseRepresentativeSubmissions({ category: 'nope', course: '', semester: '12', linkType: 'x', title: '', url: 'ftp://a' }, context).error,
        'Add the button label. Add the subject or title. Choose a semester: COM, Pre-acd or 1 to 8. That is not a web address. Paste the whole link, starting with https://. Choose a category. Choose a link type.'
    );
});

test('selected degree courses must belong to the representative\'s own department', () => {
    const ok = parseRepresentativeSubmissions({ ...full, audienceMode: 'courses', degreeCourseIds: ['4', '5'] }, context);
    assert.deepEqual(ok.entries[0].degreeCourseIds, [4, 5]);
    assert.match(parseRepresentativeSubmissions({ ...full, audienceMode: 'courses', degreeCourseIds: ['9'] }, context).error, /degree course of your department/);
    assert.match(parseRepresentativeSubmissions({ ...full, audienceMode: 'courses', degreeCourseIds: [] }, context).error, /degree course of your department/);
    assert.match(parseRepresentativeSubmissions({ ...full, audienceMode: 'everyone' }, context).error, /Choose who can see/);
});

test('a bundle shares the details and each line may carry its own button label', () => {
    const bulk = { ...full, mode: 'bulk', title: undefined, links: 'YouTube Playlist 1 | https://youtube.com/playlist?list=1\nhttps://drive.google.com/drive/folders/x' };
    const entries = parseRepresentativeSubmissions(bulk, context).entries;
    assert.equal(entries.length, 2);
    assert.equal(entries[0].title, 'YouTube Playlist 1');
    assert.equal(entries[0].url, 'https://youtube.com/playlist?list=1');
    assert.equal(entries[1].title, 'Mathematics for IT (IT1101) link 2');
    assert.equal(parseRepresentativeSubmissions({ ...bulk, links: 'Label | http://x.com' }, context).error, 'Line 1: The link must start with https:// (not http://).');
});

test('degree courses are offered only for a department with two or more active courses', () => {
    const rows = [{ id: 4, department_id: 1, name: 'A', active: true }, { id: 5, department_id: 1, name: 'B', active: true }, { id: 6, department_id: 2, name: 'C', active: true }, { id: 7, department_id: 1, name: 'D', active: false }];
    assert.deepEqual(departmentCourseChoices(rows, 1).map(course => course.id), [4, 5]);
    assert.deepEqual(departmentCourseChoices(rows, 2), []);
    assert.equal(guessLinkType('https://youtu.be/a'), 'yt');
    assert.equal(guessLinkType('https://drive.google.com/x'), 'drive');
});

test('the migration, the store and the admin card all use the new details', () => {
    const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    for (const file of ['lib/platform-schema.js', 'supabase/schema.sql']) {
        assert.match(read(file), /ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'lectureVideo'/);
        assert.match(read(file), /portal_representative_submissions_period CHECK \(semester BETWEEN 0 AND 25\)/);
    }
    const store = read('lib/representative-store.js');
    assert.match(store, /submission\.category \|\| 'lectureVideo'/);
    assert.match(store, /submission\.link_type \|\| guessLinkType/);
    const card = read('pages/team/admin/representatives.jsx');
    assert.match(card, /Button label/);
    assert.match(card, /data-review-audience/);
    assert.match(read('component/rep-ui.js'), /name="audienceMode"/);
});
