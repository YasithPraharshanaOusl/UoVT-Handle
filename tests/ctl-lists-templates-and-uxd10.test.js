// Tests for CTL-08 (five-button list helper), CTL-09 (templates + backup before delete-all), CTL-10 (developer clear-all throttles + audit export), UXD-10 (calm layer on developer space & sign-in + CSS budget).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { listActionBar, ADMIN_AND_DEV_LIST_AUDIT } from '../lib/list-toolbar.js';

const read = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('CTL-08 / CTL-09: listActionBar emits Add, Edit, Delete, Download, Delete-all with typed confirmation & download-first', () => {
    const html = listActionBar({
        add: { href: '/a/add', label: 'Add' },
        edit: { href: '/a/edit', label: 'Edit' },
        deleteOne: { href: '/a/del', label: 'Delete' },
        download: { href: '/a?export=csv', label: 'Download CSV' },
        deleteAll: { action: '/a', hiddenFields: { action: 'wipe' }, confirmWord: 'DELETE ALL', label: 'Delete all' }
    });
    for (const kind of ['add', 'edit', 'delete', 'download', 'delete-all']) {
        assert.ok(html.includes(`data-list-action="${kind}"`), kind);
    }
    assert.ok(html.includes('Download a copy first'));
    assert.ok(html.includes('pattern="DELETE ALL"'));
    assert.ok(ADMIN_AND_DEV_LIST_AUDIT.length >= 6);
});

test('CTL-09: import pages provide downloadable CSV templates', () => {
    assert.match(read('pages/team/admin/student-import.jsx'), /req\.query\?\.template === 'csv'/);
    assert.match(read('lib/admin-student-import-page.js'), /\?template=csv/);
    assert.match(read('pages/team/admin/submit.jsx'), /req\.query\?\.template === 'csv'/);
    assert.match(read('pages/team/admin/submit.jsx'), /\/team\/admin\/import\?template=csv/);
});

test('CTL-10: developer security page has clear-all cool-downs with typed DELETE ALL + blocked devices CSV download', () => {
    const sec = read('pages/team/develop/security.jsx');
    assert.match(sec, /clear-all-throttles/);
    assert.match(sec, /DELETE ALL/);
    assert.match(sec, /portal_blocked_devices&format=csv/);
});

test('UXD-10: developer UI and login load admin-calm.css and developer CSS stays under 40 KB gzip', () => {
    assert.match(read('lib/developer-ui.js'), /admin-calm\.css/);
    assert.match(read('lib/developer-auth.js'), /admin-calm\.css/);
    const gz = f => zlib.gzipSync(read(`pages/css/${f}`)).length;
    const total = ['tokens.css', 'theme.css', 'styles.css', 'loading.css', 'developer.css', 'developer-session.css', 'admin-a11y.css', 'admin-calm.css']
        .reduce((n, f) => n + gz(f), 0);
    assert.ok(total < 40 * 1024, `Developer CSS gzip: ${(total / 1024).toFixed(1)} KB`);
});
