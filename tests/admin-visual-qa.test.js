import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPhraseLibrary, phraseQueue } from '../lib/phrase-library.js';
import { renderLinksPage } from '../lib/admin-links-page.js';

const languages = [{ code: 'en', enabled: true }, { code: 'si', enabled: true }];
const items = [
    { id: 1, source_text: '-', translations: {} },
    { id: 2, source_text: 'Already translated', translations: { si: 'translated' } },
    { id: 3, source_text: 'Needs translation', translations: {} },
    { id: 4, source_text: '.env.local', translations: {} }
];
const store = {
    getTranslationStats: async () => ({ total: 4, translated: 1, pending: 3, percentage: 25 }),
    getTranslations: async () => ({ items, total: items.length })
};
test('admin defaults to useful untranslated text and respects a requested technical phrase', async () => {
    assert.equal((await loadPhraseLibrary(store, languages, {}, false)).selected.id, 3);
    assert.equal((await loadPhraseLibrary(store, languages, { phrase: '1' }, false)).selected.id, 1);
    assert.equal((await loadPhraseLibrary(store, languages, {}, true)).selected.id, 1);
});
test('admin phrase queue jumps to editor; translator queue keeps its original URL', async () => {
    const library = await loadPhraseLibrary(store, languages, {}, false);
    const html = phraseQueue('/team/admin/translations', library, false, { editorAnchor: true });
    assert.match(html, /id="phrase-list"/);
    assert.match(html, /phrase=3#phrase-edit" aria-current="true"/);
    assert.doesNotMatch(phraseQueue('/team/translator/phrases', library, false), /#phrase-edit/);
});
test('resource rows and edit drawer classify known URLs, preserve unknown short links, and never mutate data', () => {
    const resources = [
        { id: 1, subject_title: 'Drive', link_type: 'yt', link_url: 'https://drive.google.com/drive/folders/abc', cover_status: 'generated' },
        { id: 2, subject_title: 'Short', link_type: 'yt', link_url: 'https://example.com/a', cover_status: 'generated' }
    ].map(row => ({ category: 'lectureVideo', semester: 1, active: true, link_label: 'Resource', ...row }));
    const html = renderLinksPage({ resources, departments: [], pickableCourses: [], categories: [], base: '/team/admin/links', filters: { search: '', visibility: 'all', status: 'all', page: 1, pageSize: 25, total: 2, pageCount: 1 } });
    assert.match(html, /Google Drive · generated/);
    assert.match(html, /YouTube · generated/);
    assert.match(html, /&quot;linkType&quot;:&quot;drive&quot;/);
    assert.equal(resources[0].link_type, 'yt');
    assert.match(html, /data-qa-compact-filters/);
});
test('responsive controls keep navigation accessible and are scoped to admin page classes', () => {
    const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
    assert.match(read('pages/css/admin-support-staff.css'), /\.admin-support-staff-page \.admin-support-tabs \{\s*position: static;\s*display: grid;[\s\S]*?overflow: visible/);
    assert.match(read('pages/css/admin-modern.css'), /#admin-main form\[data-qa-compact-filters\]/);
    assert.match(read('pages/css/admin-resource-entry.css'), /Two compact cards per row/);
    assert.match(read('pages/css/admin-priority.css'), /#admin-main \.p1-site-nav \{\s*display: grid/);
    assert.match(read('pages/team/admin/translations.jsx'), /qa-editor-actions/);
});
