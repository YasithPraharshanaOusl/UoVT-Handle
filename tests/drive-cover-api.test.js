import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveDriveThumbnail, resolveResourceCover } from '../lib/resource-cover-provider.js';
const link = 'https://drive.google.com/file/d/abcdefghijk/view';
const thumb = 'https://lh3.googleusercontent.com/example';
test('Drive metadata uses server key and fixed host', async () => {
    const result = await resolveDriveThumbnail('https://drive.google.com/thumbnail?id=abcdefghijk', async (url, options) => {
        assert.equal(new URL(url).hostname, 'www.googleapis.com');
        assert.equal(options.headers['X-Goog-Api-Key'], 'test-key');
        assert.equal(options.redirect, 'error');
        return new Response(JSON.stringify({hasThumbnail:true,thumbnailLink:thumb}));
    }, 'test-key');
    assert.equal(result, thumb);
});
test('Drive metadata rejects foreign image hosts', async () => {
    assert.equal(await resolveDriveThumbnail('https://drive.google.com/thumbnail?id=abcdefghijk', async () => new Response(JSON.stringify({hasThumbnail:true,thumbnailLink:'https://example.com/a'})), 'test-key'), null);
});
test('Drive API fallback only when durable URL fails', async () => {
    assert.deepEqual(await resolveResourceCover(link,{probe:async url=>url===thumb,drive:async()=>thumb}),{status:'generated',url:thumb});
    assert.deepEqual(await resolveResourceCover(link,{probe:async()=>false,drive:async()=>null}),{status:'fallback',url:'/subject-images/preview-drive-file.svg'});
});
