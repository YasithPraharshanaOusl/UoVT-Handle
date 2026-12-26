import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { validPlaylistId, playlistThumbnailFromHtml, playlistThumbnailFromFeed, resolvePlaylistThumbnail } from '../lib/playlist-thumbnail.js';
const sandbox = { window: {}, URL };
vm.runInNewContext(readFileSync(new URL('../pages/js/library-card.js', import.meta.url), 'utf8'), sandbox);
const { thumbnailCandidate, thumbnailCandidates, explicitPicture } = sandbox.window.ullmsLibraryCard;
const videoId = 'abcDEF_1234';
const playlistId = 'PLabcDEF_123456';
const driveId = '1abcDEF_123456';
test('auto thumbnails support canonical video links, shorts, embeds and playlists', () => {
    for (const url of [
        'https://www.youtube.com/watch?v=' + videoId + '&list=' + playlistId,
        'https://youtu.be/' + videoId + '?si=tracking',
        'https://m.youtube.com/shorts/' + videoId,
        'https://www.youtube.com/live/' + videoId,
        'https://www.youtube-nocookie.com/embed/' + videoId
    ]) assert.equal(thumbnailCandidate(url).url, 'https://i.ytimg.com/vi/' + videoId + '/hqdefault.jpg');
    assert.equal(thumbnailCandidate('https://www.youtube.com/playlist?list=' + playlistId).playlist, playlistId);
});
test('Drive file and document previews preserve the resource key and skip folders', () => {
    for (const url of [
        'https://drive.google.com/file/d/' + driveId + '/view',
        'https://drive.google.com/open?id=' + driveId,
        'https://docs.google.com/document/d/' + driveId + '/edit',
        'https://docs.google.com/presentation/d/' + driveId + '/edit',
    ]) assert.equal(thumbnailCandidate(url).url, 'https://drive.google.com/thumbnail?id=' + driveId + '&sz=w640');
    assert.match(thumbnailCandidate('https://drive.google.com/file/d/' + driveId + '/view?resourcekey=0-abcdefghijkl').url, /resourcekey=0-abcdefghijkl/);
    assert.equal(thumbnailCandidate('https://drive.google.com/drive/folders/' + driveId), null);
});
test('never scan lookalike domains, arbitrary hosts or insecure provider links', () => {
    for (const url of ['http://youtube.com/watch?v='+videoId,'https://youtube.com.evil.test/watch?v='+videoId,'https://user@youtube.com/watch?v='+videoId,'https://youtube.com:999/watch?v='+videoId, 'https://evil.test/file.pdf','https://drive.google.com/file/d/a/view']) assert.equal(thumbnailCandidate(url), null);
});
test('manual covers take priority; provider candidates are deduped and stable under filters', () => {
    const v = {url:'https://youtu.be/'+videoId};
    const d = {url:'https://drive.google.com/file/d/'+driveId+'/view'};
    assert.equal(thumbnailCandidates({links:[d],coverLinks:[v,v,d]}).length, 2);
    assert.equal(thumbnailCandidates({links:[d],coverLinks:[v,v,d]})[0].kind, 'video');
    assert.equal(explicitPicture({image:'https://example.org/pic.jpg'}), 'https://example.org/pic.jpg');
    assert.equal(explicitPicture({image:'/subject-images/book.svg'}), '/subject-images/book.svg');
    assert.equal(explicitPicture({image:'/subject-images/default.svg'}), '');
});
test('playlist resolver accepts only provider IDs and real thumbnail metadata, never arbitrary hosts', async () => {
    assert.equal(validPlaylistId(playlistId), true);
    for (const bad of ['https://evil.test', 'x', ['PLabcDEF_123456'], 'PLabc&v=1']) assert.equal(validPlaylistId(bad), false);
    const thumb = 'https://i.ytimg.com/vi/'+videoId+'/hqdefault.jpg';
    const html = '<head><meta content="'+thumb+'" property="og:image"></head>';
    assert.equal(playlistThumbnailFromHtml(html), thumb);
    assert.equal(playlistThumbnailFromHtml('<meta property="og:image" content="https://evil.test/vi/x.jpg">'), null);
    assert.equal(playlistThumbnailFromHtml('<meta property="og:image" content="https://i.ytimg.com/logo.png">'), null);
    let calls = 0;
    const fakeFetch = async (url, opts) => {
        calls++;
        assert.equal(url, 'https://www.youtube.com/playlist?list='+playlistId);
        assert.equal(opts.redirect, 'error');
        return new Response(html, {headers:{'content-type':'text/html'}});
    };
    const results = await Promise.all([resolvePlaylistThumbnail(playlistId,fakeFetch,''), resolvePlaylistThumbnail(playlistId,fakeFetch,'')]);
    assert.deepEqual(results,[thumb,thumb]);
    assert.equal(calls,1);
    assert.equal(await resolvePlaylistThumbnail('invalid',fakeFetch),null);
});

test('playlist feed provides a first-video fallback; official key stays in the server header', async () => {
    const thumb = 'https://i.ytimg.com/vi/'+videoId+'/hqdefault.jpg';
    assert.equal(playlistThumbnailFromFeed('<feed><yt:videoId>'+videoId+'</yt:videoId></feed>'), thumb);
    assert.equal(playlistThumbnailFromFeed('<yt:videoId>bad</yt:videoId>'), null);
    const feed = await resolvePlaylistThumbnail('PLFeed_123456789', async (url) => {
        if (url.includes('/playlist?')) return new Response('', {status:403});
        assert.match(url, /youtube\.com\/feeds\/videos\.xml/);
        return new Response('<feed><yt:videoId>'+videoId+'</yt:videoId></feed>', {headers:{'content-type':'application/atom+xml'}});
    }, '');
    assert.equal(feed, thumb);
    const api = await resolvePlaylistThumbnail('PLApi_123456789', async (url, opts) => {
        assert.match(url, /^https:\/\/youtube\.googleapis\.com\/youtube\/v3\/playlists/);
        assert.equal(opts.headers['X-Goog-Api-Key'], 'test-key');
        assert.ok(!url.includes('test-key'));
        return new Response(JSON.stringify({items:[{snippet:{thumbnails:{high:{url:thumb}}}}]}), {headers:{'content-type':'application/json'}});
    }, 'test-key');
    assert.equal(api, thumb);
});
