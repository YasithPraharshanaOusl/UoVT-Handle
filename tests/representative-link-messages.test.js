// Tests for: clear error messages when a representative shares video links (ROLE-41).
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import { isRepresentativeVideoUrl, videoLinkProblem, parseRepresentativeSubmissions } from '../api/representative.js';

const good = { title: 'Lecture 1', course: 'Computing', semester: '2', url: 'https://youtu.be/abc123' };

test('a link problem is one sentence that says what to change, and a usable link has none', () => {
    assert.equal(videoLinkProblem('https://youtu.be/abc123'), '');
    assert.equal(videoLinkProblem('  https://drive.google.com/file/d/x/view  '), '');
    assert.match(videoLinkProblem(''), /Paste a video link/);
    assert.match(videoLinkProblem(undefined), /Paste a video link/);
    assert.match(videoLinkProblem('youtube.com/watch?v=1'), /not a web address/);
    assert.match(videoLinkProblem('ftp://youtube.com/x'), /not a web address/);
    assert.match(videoLinkProblem('http://youtube.com/watch?v=1'), /https:\/\//);
    assert.match(videoLinkProblem('https://example.com/video'), /Only YouTube and Google Drive/);
});

test('the yes/no check answers exactly as before', () => {
    const yes = ['https://youtu.be/a', 'https://www.youtube.com/watch?v=a', 'https://m.youtube.com/x', 'https://drive.google.com/file/d/a', 'https://docs.google.com/document/d/a'];
    const no = ['http://youtube.com/a', 'https://example.com', 'https://youtube.com.evil.com/a', 'https://notyoutube.com/a', 'javascript:alert(1)', 'ftp://youtu.be/a', '', 'not a link', null, undefined, 42];
    for (const value of yes) assert.equal(isRepresentativeVideoUrl(value), true, String(value));
    for (const value of no) assert.equal(isRepresentativeVideoUrl(value), false, String(value));
});

test('one video: the message names the field that is wrong, and a good entry passes unchanged', () => {
    assert.deepEqual(parseRepresentativeSubmissions(good).entries, [{ title: 'Lecture 1', course: 'Computing', semester: 2, url: 'https://youtu.be/abc123', note: '' }]);
    assert.equal(parseRepresentativeSubmissions({ ...good, title: '' }).error, 'Add a title for the video.');
    assert.equal(parseRepresentativeSubmissions({ ...good, course: '  ' }).error, 'Add the course name.');
    assert.equal(parseRepresentativeSubmissions({ ...good, semester: '9' }).error, 'Choose a semester from 1 to 8.');
    assert.equal(parseRepresentativeSubmissions({ ...good, semester: 'Year 1' }).error, 'Choose a semester from 1 to 8.');
    assert.equal(parseRepresentativeSubmissions({ ...good, url: 'http://youtu.be/a' }).error, 'The link must start with https:// (not http://).');
});

test('one video: several problems are told together, so the person fixes them in one go', () => {
    const { error } = parseRepresentativeSubmissions({ title: '', course: '', semester: '', url: 'https://example.com' });
    assert.equal(error, 'Add a title for the video. Add the course name. Choose a semester from 1 to 8. Only YouTube and Google Drive links are accepted.');
});

test('many links: course and semester are told once, each bad link names its line, and the limit says how many were added', () => {
    const bulk = { mode: 'bulk', course: 'Computing', semester: '3', note: '' };
    assert.equal(parseRepresentativeSubmissions({ ...bulk, links: 'https://youtu.be/a\nhttps://youtu.be/b' }).entries.length, 2);
    assert.equal(parseRepresentativeSubmissions({ ...bulk, links: '  \n ' }).error, 'Paste at least one video link, one on each line.');
    assert.equal(parseRepresentativeSubmissions({ ...bulk, course: '', semester: '0', links: 'https://youtu.be/a\nhttps://youtu.be/b' }).error, 'Add the course name. Choose a semester from 1 to 8.');
    assert.equal(
        parseRepresentativeSubmissions({ ...bulk, links: 'https://youtu.be/a\nhttp://youtu.be/b\nhttps://example.com/c' }).error,
        'Line 2: The link must start with https:// (not http://). Line 3: Only YouTube and Google Drive links are accepted.'
    );
    const tooMany = Array.from({ length: 51 }, (_, i) => `https://youtu.be/${i}`).join('\n');
    assert.equal(parseRepresentativeSubmissions({ ...bulk, links: tooMany }).error, 'Add at most 50 video links at a time (you added 51).');
});
