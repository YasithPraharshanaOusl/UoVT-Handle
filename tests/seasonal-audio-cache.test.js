import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../pages/sw.js', import.meta.url), 'utf8');
const origin = 'https://ullms.ypcs.com.lk';
const tigris = 'https://ullms-asset.t3.tigrisfiles.io';
const bytes = new Uint8Array([79,103,103,83,4,5,6,7,8,9,10,11]);

function harness({ brokenCache = false, badPayload = false } = {}) {
    const stores = new Map(), calls = [], events = {};
    const keyFor = key => typeof key === 'string' ? key : key.url;
    const cacheStorage = {
        async open(name) {
            if (brokenCache) throw Error('unavailable');
            if (!stores.has(name)) stores.set(name,new Map());
            const store = stores.get(name);
            return {
                async match(key) { return store.get(keyFor(key))?.clone(); },
                async put(key,response) { store.set(keyFor(key),response.clone()); }
            };
        },
        async keys() { return [...stores.keys()]; },
        async delete(name) { return stores.delete(name); }
    };
    const fakeFetch = async (input, options) => {
        const url = new URL(keyFor(input),origin);
        calls.push({ url:url.href, options });
        if (url.origin === origin && url.searchParams.get('format') === 'json') {
            return Response.json({ url:tigris + '/' + url.searchParams.get('track') + '.opus?X-Amz-Signature=temporary' });
        }
        if (url.origin === tigris) {
            return new Response(bytes, { status:badPayload ? 206 : 200, headers:{'Content-Type':'audio/ogg','Content-Length':String(bytes.length)} });
        }
        return new Response('network fallback',{status:200});
    };
    const self = { location: new URL(origin+'/sw.js?v=test'), clients:{claim:async()=>{}}, skipWaiting:async()=>{},
        addEventListener(name,fn) { events[name]=fn; } };
    vm.runInNewContext(source,{ self, caches:cacheStorage, fetch:fakeFetch, URL, URLSearchParams, Response, Headers, ArrayBuffer, Uint8Array });
    const request = (track, range, attempt=1, destination='audio') => {
        let answer;
        events.fetch({ request:{url:origin+'/api/seasonal-music?track='+track+'&attempt='+attempt,method:'GET',destination,headers:new Headers(range ? {Range:range}: {})}, respondWith(promise){answer=promise;} });
        return answer;
    };
    return { stores, calls, events, request, cacheStorage };
}

test('one full anonymous download serves all later rounds and byte ranges without storing a signed URL', async () => {
    const h=harness();
    const [first, second] = await Promise.all([h.request('before','bytes=0-3',1),h.request('before','bytes=4-7',2)]);
    assert.equal(first.status,206); assert.equal(first.headers.get('content-range'),'bytes 0-3/12');
    assert.deepEqual([...new Uint8Array(await first.arrayBuffer())],[79,103,103,83]);
    assert.deepEqual([...new Uint8Array(await second.arrayBuffer())],[4,5,6,7]);
    const resumed=await h.request('before','bytes=8-',3);
    assert.equal(resumed.headers.get('X-ULLMS-Audio-Cache'),'HIT');
    assert.deepEqual([...new Uint8Array(await resumed.arrayBuffer())],[8,9,10,11]);
    const full=await h.request('before',null,4);
    assert.equal(full.status,200); assert.equal(full.headers.get('content-type'),'audio/ogg');
    assert.deepEqual([...new Uint8Array(await full.arrayBuffer())],[...bytes]);
    assert.equal(h.calls.length,2); // one signing request + one complete object transfer
    assert.equal(h.calls[0].options.credentials,'omit'); assert.equal(h.calls[1].options.credentials,'omit');
    assert.equal(h.calls[1].options.mode,'cors');
    assert.deepEqual([...h.stores.get('ullms-seasonal-audio-v1').keys()],[origin+'/api/seasonal-music?track=before']);
    await h.request('voice-si','bytes=0-',5);
    assert.equal(h.calls.length,4);
});

test('suffix, bounded, open and unsatisfiable byte ranges are handled correctly',async()=>{
    const h=harness();
    const suffix=await h.request('before','bytes=-3');
    assert.equal(suffix.headers.get('Content-Range'),'bytes 9-11/12');
    assert.deepEqual([...new Uint8Array(await suffix.arrayBuffer())],[9,10,11]);
    const clamped=await h.request('before','bytes=10-400');
    assert.equal(clamped.headers.get('Content-Range'),'bytes 10-11/12');
    const invalid=await h.request('before','bytes=99-');
    assert.equal(invalid.status,416);
    assert.equal(invalid.headers.get('Content-Range'),'bytes */12');
    assert.equal(h.calls.length,2);
});

test('unsupported cache or incomplete responses fall back to streaming and leave private API requests untouched',async()=>{
    const h=harness({brokenCache:true});
    const response=await h.request('before','bytes=0-');
    assert.equal(await response.text(),'network fallback');
    assert.equal(h.calls.length,1);
    assert.equal(h.request('before',null,1,'document'),undefined);
    assert.equal(h.request('unknown',null),undefined);
    let intercepted=false;
    h.events.fetch({request:{url:origin+'/api/student/session',method:'GET',destination:'audio',headers:new Headers()},respondWith(){intercepted=true;}});
    assert.equal(intercepted,false);
    const partial=harness({badPayload:true});
    assert.equal(await (await partial.request('before','bytes=0-')).text(),'network fallback');
    assert.equal(partial.stores.get('ullms-seasonal-audio-v1').size,0);
});

test('new deployment preserves public audio while logout cache cleanup clears it',async()=>{
    const h=harness();
    await h.request('before','bytes=0-');
    await h.cacheStorage.open('ullms-shell-old');
    await h.cacheStorage.open('ullms-seasonal-audio-old');
    let promise;
    h.events.activate({waitUntil(p){promise=p;}}); await promise;
    assert.ok(h.stores.has('ullms-seasonal-audio-v1'));
    assert.ok(!h.stores.has('ullms-shell-old'));
    assert.ok(!h.stores.has('ullms-seasonal-audio-old'));
    h.events.message({data:{type:'clear-caches',preserveSeasonalAudio:true},waitUntil(p){promise=p;}}); await promise;
    assert.ok(h.stores.has('ullms-seasonal-audio-v1'));
    h.events.message({data:{type:'clear-caches'},waitUntil(p){promise=p;}}); await promise;
    assert.equal(h.stores.size,0);
});
