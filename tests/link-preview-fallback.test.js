import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { previewSource, previewImageFromHtml, resolvePublicPreview, resolveResourceCover } from '../lib/resource-cover-provider.js';
const folder = 'https://drive.google.com/drive/u/1/folders/abcdefghijkl?usp=sharing&resourcekey=0-abcdefghijkl';
const image = 'https://lh3.googleusercontent.com/example';
const page = 'https://drive.google.com/drive/folders/abcdefghijkl?resourcekey=0-abcdefghijkl';
test('normalize folder URL, no child file enumeration', async () => {
    assert.equal(previewSource(folder).page, page);
    let requests = 0;
    const actual = await resolvePublicPreview(folder, async (url, options) => {
        requests++;
        assert.equal(url, page);
        assert.equal(options.redirect, 'error');
        return new Response('<head><meta property="og:image" content="' + image + '"></head>', {headers:{'content-type':'text/html'}});
    });
    assert.equal(actual, image);
    assert.equal(requests, 1);
    assert.deepEqual(await resolveResourceCover(folder, {preview:async()=>actual,probe:async()=>true}), { status:'generated',url:image });
    assert.deepEqual(await resolveResourceCover(folder, {preview:async()=>null}), {status:'fallback',url:'/subject-images/preview-drive-folder.svg'});
});
test('public metadata only: reject external images, lookalikes, private/insecure URLs', async () => {
    assert.equal(previewImageFromHtml('<meta property="og:image" content="https://evil.test/a.jpg">', page), null);
    const never = async () => { throw new Error('unexpected network'); };
    for (const url of ['https://127.0.0.1/a', 'https://drive.google.com.evil.test/drive/folders/abcdefghijkl','https://t.me/joinchat/abc','http://drive.google.com/drive/folders/abcdefghijkl']) {
        assert.equal(await resolvePublicPreview(url, never), null);
    }
    assert.deepEqual(await resolveResourceCover('https://example.com/a',{probe:never,preview:never}),{status:'fallback',url:'/subject-images/preview-web.svg'});
});
test('Telegram public metadata or local platform fallback', async () => {
    const link = 'https://t.me/examplechannel/42';
    const thumb = 'https://cdn4.telesco.pe/file/example.jpg';
    assert.equal(previewImageFromHtml('<meta name="twitter:image" content="'+thumb+'">',link),thumb);
    assert.deepEqual(await resolveResourceCover(link,{preview:async()=>null}),{status:'fallback',url:'/subject-images/preview-telegram.svg'});
});
test('saved provider CDN and strictly named local fallback render without student metadata scan', () => {
    const sandbox={window:{},URL};
    const code=readFileSync(new URL('../pages/js/library-card.js',import.meta.url),'utf8');
    vm.runInNewContext(code,sandbox);
    const {savedAutomaticPicture}=sandbox.window.ullmsLibraryCard;
    assert.equal(savedAutomaticPicture({autoImage:image}),image);
    assert.equal(savedAutomaticPicture({autoImage:'https://cdn4.telesco.pe/file/example.jpg'}),'https://cdn4.telesco.pe/file/example.jpg');
    for(const name of ['drive-folder','drive-file','youtube','telegram','web']) {
        const url='/subject-images/preview-'+name+'.svg';
        assert.equal(savedAutomaticPicture({autoImage:url}),url);
        assert.ok(existsSync(new URL('../public'+url,import.meta.url)));
    }
    assert.equal(savedAutomaticPicture({autoImage:'/subject-images/preview-unknown.svg'}),'');
    assert.equal(savedAutomaticPicture({autoImage:'https://evil.test/a'}),'');
    assert.doesNotMatch(code,/\bfetch\(/);
});
