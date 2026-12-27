import test from 'node:test';
import assert from 'node:assert/strict';
import { detectResourcePlatform, resolveResourcePlatform } from '../pages/js/resource-link-platform.js';
import { isNonTranslatableSource } from '../lib/translation-source.js';
import { validateTranslationDraft } from '../lib/translator-validators.js';

test('platform detection uses actual HTTPS host, including folders and playlists', () => {
    const cases = [
        ['https://www.youtube.com/playlist?list=123', 'yt'],
        ['https://youtu.be/abc', 'yt'],
        ['https://drive.google.com/drive/folders/abc', 'drive'],
        ['https://docs.google.com/document/d/abc/edit', 'drive'],
        ['https://t.me/channel', 'telegram'],
        ['https://chat.whatsapp.com/abc', 'whatsapp'],
        ['https://youtube.com.evil.example/watch', null],
        ['https://evil.example/?url=https://drive.google.com', null],
        ['https://drive.google.com@evil.example/', null],
        ['http://youtube.com/watch', null], ['not a URL', null]
    ];
    for (const [url, expected] of cases) assert.equal(detectResourcePlatform(url), expected, url);
    assert.equal(resolveResourcePlatform('https://drive.google.com/drive/folders/a', 'yt'), 'drive');
    assert.equal(resolveResourcePlatform('https://example.com/short', 'drive'), 'drive');
    assert.equal(resolveResourcePlatform('https://example.com', 'invalid'), null);
});
test('technical source filter is conservative and retains localized text', () => {
    for (const source of ['...', '123', '.env.local', '/team/admin/site', 'https://example.com']) assert.equal(isNonTranslatableSource(source), true, source);
    for (const source of ['Hello', 'Read the document.', 'සිංහල', 'தமிழ்', 'Use .env.local for configuration']) assert.equal(isNonTranslatableSource(source), false, source);
});
test('translation review preserves placeholders and markup', () => {
    assert.ok(validateTranslationDraft({sourceText:'<b>Hello {name}</b>', translation:'<b>හෙලෝ {name}</b>'}).value);
    assert.ok(validateTranslationDraft({sourceText:'<b>Hello {name}</b>', translation:'Hello {name}'}).error);
    assert.ok(validateTranslationDraft({sourceText:'Hello {name}', translation:'Hello'}).error);
    assert.ok(validateTranslationDraft({sourceText:'Hello', translation:'<script>Hello</script>'}).error);
});
