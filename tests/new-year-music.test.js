import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { signSeasonalTrack, registerSeasonalMusicApi } from '../api/seasonal-music.js';
import { selectNewYearTrack } from '../pages/js/new-year-music-clock.js';
import { createMusicPositionStore } from '../pages/js/new-year-music-position.js';

const credentials = { accessKeyId: 'demo-id', secretAccessKey: 'demo-secret', now: new Date('2026-12-29T04:00:00Z') };
const midnight = Date.parse('2026-12-31T18:30:00Z');

test('phase switches at the last 60 seconds and Colombo midnight', () => {
    for (const [time, expected] of [[midnight - 60001, 'before'], [midnight - 60000, 'countdown'], [midnight - 1, 'countdown'], [midnight, 'after'], [midnight + 3600000, 'after']]) {
        assert.equal(selectNewYearTrack(time, midnight), expected);
        assert.equal(selectNewYearTrack(time), expected);
    }
});

test('SigV4 matches an independently calculated fixture and changes on renewal', () => {
    const url = new URL(signSeasonalTrack('before', credentials));
    assert.equal(url.host, 'ullms-asset.t3.tigrisfiles.io');
    assert.equal(url.pathname, '/ULLMS-New-Year-Before-Midnight-Under1MB.opus');
    assert.equal(url.searchParams.get('X-Amz-Signature'), '1ab622ac1eb3570d439a1289b312b0593e429016862346eac822d4dc8d028532');
    assert.equal(url.searchParams.get('X-Amz-Expires'), '86400');
    assert.ok(!url.href.includes(credentials.secretAccessKey));
    assert.notEqual(url.href, signSeasonalTrack('before', { ...credentials, now: new Date('2026-12-30T04:00:00Z') }));
    assert.equal(new URL(signSeasonalTrack('after', credentials)).pathname, '/ULLMS-New-Year-After-Midnight-Under1MB.opus');
    assert.equal(new URL(signSeasonalTrack('countdown', credentials)).pathname, '/dreaming-big-48k-stereo.mp3');
    for (const invalid of ['constructor', '__proto__', '../secret', ['before'], null]) assert.equal(signSeasonalTrack(invalid, credentials), null);
    assert.throws(() => signSeasonalTrack('before', {}));
});

test('registered route allows only named assets and fails closed without credentials', () => {
    let handler;
    registerSeasonalMusicApi({ get(path, fn) { assert.equal(path, '/api/seasonal-music'); handler = fn; } });
    const oldId = process.env.TIGRIS_ACCESS_KEY_ID, oldSecret = process.env.TIGRIS_SECRET_ACCESS_KEY;
    function call(track) {
        const result = {};
        handler({ query: { track } }, { setHeader(k, v) { result[k] = v; }, status(code) { result.status = code; return this; }, json(data) { result.data = data; }, redirect(code, url) { result.status = code; result.url = url; } });
        return result;
    }
    try {
        delete process.env.TIGRIS_ACCESS_KEY_ID; delete process.env.TIGRIS_SECRET_ACCESS_KEY;
        assert.equal(call('before').status, 503);
        assert.equal(call('../secret').status, 404);
        process.env.TIGRIS_ACCESS_KEY_ID = credentials.accessKeyId;
        process.env.TIGRIS_SECRET_ACCESS_KEY = credentials.secretAccessKey;
        const response = call('after');
        assert.equal(response.status, 307);
        assert.equal(response['Cache-Control'], 'private, no-store');
        assert.equal(new URL(response.url).pathname, '/ULLMS-New-Year-After-Midnight-Under1MB.opus');
    } finally {
        if (oldId === undefined) delete process.env.TIGRIS_ACCESS_KEY_ID; else process.env.TIGRIS_ACCESS_KEY_ID = oldId;
        if (oldSecret === undefined) delete process.env.TIGRIS_SECRET_ACCESS_KEY; else process.env.TIGRIS_SECRET_ACCESS_KEY = oldSecret;
    }
});

test('enabled player switches phases, renews failed requests twice, and stops cleanly', async () => {
    const source = readFileSync(new URL('../pages/js/new-year-experience.js', import.meta.url), 'utf8');
    const start = source.indexOf('    function desiredMusicTrack()');
    const end = source.indexOf("    music.addEventListener('play'", start);
    const code = source.slice(start, end);
    let time = midnight - 120000, requests = [], reject = false;
    const music = { paused: true, volume: .42, set src(value) { requests.push(value); }, async play() { if (reject) throw new Error('network'); this.paused = false; }, pause() { this.paused = true; }, removeAttribute() {}, load() {}, addEventListener() {} };
    const context = vm.createContext({ selectNewYearTrack, adminPreview: false, musicPosition: createMusicPositionStore(() => null), pendingMusicSeek: null, lastMusicCheckpoint: 0, now: () => time, event: { countdownAt: midnight }, previewTrack: null, music, musicEnabled: false, musicTrack: null, musicPhaseTimer: 0, musicRetry: 0, musicWaitingForGesture: false, musicRequest: 0, musicPending: false, musicError: false, musicPlaying: false, musicFadeTimer: 0, musicBaseVolume: .42, clearInterval() {}, setInterval() { return 1; }, publishMusicState() {} });
    vm.runInContext(code, context);
    vm.runInContext('syncMusicPhase()', context);
    assert.equal(requests.length, 0);
    await vm.runInContext('toggleMusic(true)', context);
    assert.match(requests.at(-1), /track=before/);
    time = midnight - 60000; vm.runInContext('syncMusicPhase()', context);
    assert.match(requests.at(-1), /track=countdown/);
    time = midnight; vm.runInContext('syncMusicPhase()', context);
    assert.match(requests.at(-1), /track=after/);
    reject = true;
    const previous = requests.length;
    await vm.runInContext('toggleMusic(true)', context);
    assert.equal(requests.length - previous, 3);
    assert.equal(context.musicError, true);
    vm.runInContext('stopMusic(); syncMusicPhase()', context);
    assert.equal(requests.length - previous, 3);
    assert.equal(music.paused, true);
});

test('music defaults on, respects a saved off choice, and waits for real user interaction after autoplay denial', async () => {
    const source = readFileSync(new URL('../pages/js/new-year-experience.js', import.meta.url), 'utf8');
    const start = source.indexOf('    function desiredMusicTrack()');
    const end = source.indexOf("    music.addEventListener('play'", start);
    const code = source.slice(start, end);
    let saved = 'off', denied = true, plays = 0;
    const music = { paused: true, volume: .42, async play() { plays++; if (denied) throw Object.assign(new Error('blocked'), { name: 'NotAllowedError' }); this.paused = false; }, pause() { this.paused = true; }, removeAttribute() {}, load() {}, addEventListener() {} };
    const context = vm.createContext({ selectNewYearTrack, musicPosition: createMusicPositionStore(() => null), pendingMusicSeek: null, lastMusicCheckpoint: 0, now: () => midnight - 120000, event: { countdownAt: midnight }, previewTrack: null, music, musicEnabled: false, musicTrack: null, musicPhaseTimer: 0, musicRetry: 0, musicWaitingForGesture: false, musicAutoStarted: false, musicRequest: 0, musicPending: false, musicError: false, musicPlaying: false, musicFadeTimer: 0, musicBaseVolume: .42, MUSIC_KEY: 'ullms-festive-music', adminPreview: false, document: { visibilityState: 'visible' }, localStorage: { getItem() { return saved; } }, clearInterval() {}, setInterval() { return 1; }, publishMusicState() {} });
    vm.runInContext(code, context);
    vm.runInContext('startDefaultMusic()', context);
    assert.equal(plays, 0);
    saved = null; context.musicAutoStarted = false;
    context.document.visibilityState = 'hidden';
    vm.runInContext('startDefaultMusic()', context);
    assert.equal(plays, 0);
    context.document.visibilityState = 'visible';
    vm.runInContext('startDefaultMusic()', context);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(plays, 1);
    assert.equal(context.musicEnabled, true);
    assert.equal(context.musicWaitingForGesture, true);
    assert.equal(context.musicError, false);
    vm.runInContext("onMusicGesture({isTrusted:false,type:'click'}); syncMusicPhase()", context);
    assert.equal(plays, 1);
    vm.runInContext("onMusicGesture({isTrusted:true,type:'click',target:{closest:()=>true}})", context);
    assert.equal(plays, 1);
    denied = false;
    vm.runInContext("onMusicGesture({isTrusted:true,type:'click'})", context);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(plays, 2);
    assert.equal(context.musicWaitingForGesture, false);
    vm.runInContext("stopMusic(); onMusicGesture({isTrusted:true,type:'click'})", context);
    assert.equal(plays, 2);
    assert.equal(context.musicEnabled, false);
});

test('tab cursor is isolated by track and New Year edition', () => {
    const data = new Map();
    const storage = { getItem: k => data.get(k), setItem: (k,v) => data.set(k,v), removeItem: k => data.delete(k) };
    const firstPage = createMusicPositionStore(() => storage);
    firstPage.write('before', midnight, 43.25);
    const nextPage = createMusicPositionStore(() => storage);
    assert.equal(nextPage.read('before', midnight), 43.25);
    assert.equal(nextPage.read('countdown', midnight), 0);
    assert.equal(nextPage.read('before', midnight + 365*86400000), 0);
    firstPage.write('before', midnight, NaN);
    assert.equal(nextPage.read('before', midnight), 43.25);
    nextPage.clear();
    assert.equal(firstPage.read('before', midnight), 0);
    assert.equal(createMusicPositionStore(() => { throw Error('storage denied'); }).read('before', midnight), 0);
});

test('pagehide saves position, next document resumes, and a phase change starts a new track', async () => {
    const source = readFileSync(new URL('../pages/js/new-year-experience.js', import.meta.url), 'utf8');
    const code = source.slice(source.indexOf('    function desiredMusicTrack()'), source.indexOf("    music.addEventListener('play'"));
    const data = new Map();
    const storage = { getItem: k => data.get(k), setItem: (k,v) => data.set(k,v), removeItem: k => data.delete(k) };
    let time = midnight - 120000;
    function makePage() {
        const listeners = {};
        const music = {
            paused: true, currentTime: 0, readyState: 1, duration: 180,
            set src(url) { this.currentTime = 0; this.url = url; },
            async play() { this.paused = false; },
            pause() { this.paused = true; },
            load() { this.currentTime = 0; this.readyState = 0; },
            removeAttribute() {}, addEventListener(name, fn) { listeners[name] = fn; }
        };
        const context = vm.createContext({ selectNewYearTrack, now: () => time, event: { countdownAt: midnight }, previewTrack: null, music, musicPosition: createMusicPositionStore(() => storage), pendingMusicSeek: null, lastMusicCheckpoint: 0, musicEnabled: false, musicTrack: null, musicPhaseTimer: 0, musicRetry: 0, musicWaitingForGesture: false, musicAutoStarted: false, musicRequest: 0, musicPending: false, musicError: false, musicPlaying: false, musicFadeTimer: 0, musicBaseVolume: .42, MUSIC_KEY: 'ullms-festive-music', adminPreview: false, document: { visibilityState:'visible' }, localStorage: { getItem() { return null; } }, clearInterval() {}, setInterval() { return 1; }, publishMusicState() {} });
        vm.runInContext(code, context);
        return { context, music, listeners };
    }
    const first = makePage();
    await vm.runInContext('toggleMusic(true)', first.context);
    first.music.currentTime = 43.25;
    vm.runInContext('onMusicPageHide()', first.context);
    assert.equal(first.music.paused, true);
    const next = makePage();
    await vm.runInContext('toggleMusic(true)', next.context);
    assert.equal(next.music.currentTime, 43.25);
    next.listeners.loadedmetadata();
    next.music.currentTime = 51;
    vm.runInContext('onMusicPageHide()', next.context);
    vm.runInContext('onMusicPageShow({persisted:true})', first.context);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(first.music.currentTime, 51);
    time = midnight - 50000;
    vm.runInContext('syncMusicPhase()', first.context);
    assert.match(first.music.url, /track=countdown/);
    assert.equal(first.music.currentTime, 0);
});
