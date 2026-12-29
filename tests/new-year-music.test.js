import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { signSeasonalTrack, registerSeasonalMusicApi } from '../api/seasonal-music.js';
import { selectNewYearTrack } from '../pages/js/new-year-music-clock.js';
import { createMusicPositionStore } from '../pages/js/new-year-music-position.js';
import { MUSIC_BREAK_MS, MUSIC_SEQUENCE, sequenceAsset, nextSequenceStep, isSequenceBreak } from '../pages/js/new-year-music-sequence.js';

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
    assert.equal(new URL(signSeasonalTrack('voice-si', credentials)).pathname, '/ULLMS-New-Year-Voiceover-SI.opus');
    assert.equal(new URL(signSeasonalTrack('voice-en', credentials)).pathname, '/ULLMS-New-Year-Voiceover-EN.opus');
    for (const invalid of ['constructor', '__proto__', '../secret', ['before'], null]) assert.equal(signSeasonalTrack(invalid, credentials), null);
    assert.throws(() => signSeasonalTrack('before', {}));
});

test('registered route allows only named assets and fails closed without credentials', () => {
    let handler;
    registerSeasonalMusicApi({ get(path, fn) { assert.equal(path, '/api/seasonal-music'); handler = fn; } });
    const oldId = process.env.TIGRIS_ACCESS_KEY_ID, oldSecret = process.env.TIGRIS_SECRET_ACCESS_KEY;
    function call(track, format) {
        const result = {};
        handler({ query: { track, format } }, { setHeader(k, v) { result[k] = v; }, status(code) { result.status = code; return this; }, json(data) { result.data = data; }, redirect(code, url) { result.status = code; result.url = url; } });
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
        const signed = call('voice-si', 'json');
        assert.equal(signed.status, 200);
        assert.equal(signed['Cache-Control'], 'private, no-store');
        assert.equal(new URL(signed.data.url).pathname, '/ULLMS-New-Year-Voiceover-SI.opus');
    } finally {
        if (oldId === undefined) delete process.env.TIGRIS_ACCESS_KEY_ID; else process.env.TIGRIS_ACCESS_KEY_ID = oldId;
        if (oldSecret === undefined) delete process.env.TIGRIS_SECRET_ACCESS_KEY; else process.env.TIGRIS_SECRET_ACCESS_KEY = oldSecret;
    }
});

const settle = () => new Promise(resolve => setImmediate(resolve));
const makeStorage = () => {
    const data = new Map();
    return { getItem: key => data.get(key), setItem: (key,value) => data.set(key,value), removeItem: key => data.delete(key) };
};
function makePage({ storage = makeStorage(), preference = null, time = midnight - 120000 } = {}) {
    const source = readFileSync(new URL('../pages/js/new-year-experience.js', import.meta.url), 'utf8');
    const start = source.indexOf('    function realMusicPhase()');
    const end = source.indexOf("    music.addEventListener('play'", start);
    const listeners = {}, timers = new Map(), requests = [];
    let nextTimer = 0, rejection = null;
    const music = {
        paused: true, ended: false, currentTime: 0, readyState: 1, duration: 180, volume: .42, loop: false,
        set src(url) { this.url = url; this.currentTime = 0; this.ended = false; this.readyState = 1; requests.push(url); },
        async play() { if (rejection) throw Object.assign(new Error('blocked'), {name: rejection}); this.paused = false; },
        pause() { this.paused = true; }, load() { this.currentTime = 0; this.readyState = 0; },
        removeAttribute() {}, addEventListener(name,fn) { listeners[name] = fn; }
    };
    const context = vm.createContext({
        selectNewYearTrack, MUSIC_BREAK_MS, sequenceAsset, nextSequenceStep, isSequenceBreak,
        now: () => time, event: { countdownAt: midnight }, previewTrack: null, music,
        musicPosition: createMusicPositionStore(() => storage), pendingMusicSeek: null, lastMusicCheckpoint: 0,
        cyclePhase: null, cycleStep: 0, cyclePosition: 0, cycleRemaining: 0, sourcePhase: null, sourceStep: -1, gapTimer: 0, gapUntil: 0,
        musicEnabled: false, musicTrack: null, musicPhaseTimer: 0, musicRetry: 0, musicWaitingForGesture: false,
        musicAutoStarted: false, musicRequest: 0, musicPending: false, musicError: false, musicPlaying: false,
        musicFadeTimer: 0, musicBaseVolume: .42, MUSIC_KEY: 'ullms-festive-music', adminPreview: false,
        document: { visibilityState: 'visible' }, localStorage: { getItem() { return preference; } },
        clearInterval() {}, setInterval() { return 1; }, publishMusicState() {},
        setTimeout(fn, delay) { const id = ++nextTimer; timers.set(id,{fn,delay}); return id; },
        clearTimeout(id) { timers.delete(id); }
    });
    vm.runInContext(source.slice(start,end),context);
    return {
        context, music, requests, timers, listeners, run: code => vm.runInContext(code,context),
        time(value) { time = value; }, reject(value) { rejection = value; },
        async end() { music.ended = true; music.paused = true; listeners.ended(); await settle(); },
        async finishGap() { const entry = timers.get(context.gapTimer); assert.ok(entry); entry.fn(); await settle(); }
    };
}
test('complete sequence contains five music rounds, both narrations and five silent breaks', async () => {
    const p=makePage();
    await p.run('toggleMusic(true)');
    const actual = [];
    for(let i=0;i<MUSIC_SEQUENCE.length;i++) {
        actual.push(p.context.musicTrack || 'break');
        if(p.context.musicTrack) await p.end();
        else { assert.equal(p.music.paused,true); assert.ok(p.timers.get(p.context.gapTimer).delay <= 10000); await p.finishGap(); }
    }
    assert.deepEqual(actual,['voice-si','before','break','voice-en','before','break','before','break','before','break','before','break']);
    assert.equal(p.context.musicTrack,'voice-si');
});
test('Colombo countdown interrupts a voiceover or gap and after midnight music takes priority', async () => {
    const p=makePage();
    await p.run('toggleMusic(true)');
    assert.equal(p.context.musicTrack,'voice-si');
    p.time(midnight-60000); p.run('syncMusicPhase()'); await settle();
    assert.equal(p.context.musicTrack,'countdown'); assert.equal(p.music.loop,true);
    p.time(midnight); p.run('syncMusicPhase()'); await settle();
    assert.equal(p.context.musicTrack,'after'); assert.equal(p.music.loop,false);
    await p.end(); assert.equal(p.context.musicTrack,null);
    await p.finishGap(); assert.equal(p.context.musicTrack,'voice-en');
});
test('saved off preference, autoplay denial and bounded network retries remain intact',async () => {
    const off=makePage({preference:'off'}); off.run('startDefaultMusic()'); assert.equal(off.requests.length,0);
    const p=makePage(); p.reject('NotAllowedError'); p.run('startDefaultMusic()'); await settle();
    assert.equal(p.requests.length,1); assert.equal(p.context.musicWaitingForGesture,true);
    p.run("onMusicGesture({isTrusted:false,type:'click'})"); assert.equal(p.requests.length,1);
    p.reject(null); p.run("onMusicGesture({isTrusted:true,type:'click'})"); await settle();
    assert.equal(p.context.musicWaitingForGesture,false);
    await p.end(); assert.equal(p.context.musicTrack,'before');
    p.reject('NetworkError'); await p.run("playMusicTrack('before')");
    assert.equal(p.context.musicError,true);
    p.run('stopMusic(); syncMusicPhase()');
    assert.equal(p.context.musicEnabled,false); assert.equal(p.music.paused,true);
});
test('resume restores exact round and track position on another page', async () => {
    const storage=makeStorage(), p=makePage({storage});
    await p.run('toggleMusic(true)'); await p.end();
    p.music.currentTime=43.25; p.run('onMusicPageHide()');
    const next=makePage({storage}); await next.run('toggleMusic(true)');
    assert.equal(next.context.cycleStep,1); assert.equal(next.context.musicTrack,'before'); assert.equal(next.music.currentTime,43.25);
    next.listeners.loadedmetadata();
    next.music.currentTime=51; next.run('onMusicPageHide()');
    p.run('onMusicPageShow({persisted:true})'); await settle();
    assert.equal(p.music.currentTime,51);
});
test('navigation preserves a quiet interval instead of starting a track early', async () => {
    const storage=makeStorage(), p=makePage({storage});
    await p.run('toggleMusic(true)'); await p.end(); await p.end();
    assert.equal(p.context.cycleStep,2);
    p.context.gapUntil=Date.now()+3500;
    p.run('onMusicPageHide()');
    const next=makePage({storage}); await next.run('toggleMusic(true)');
    assert.equal(next.context.cycleStep,2); assert.equal(next.requests.length,0);
    assert.ok(next.timers.get(next.context.gapTimer).delay <= 3500);
    await next.finishGap(); assert.equal(next.context.musicTrack,'voice-en');
});
test('tab cursor is isolated by track and New Year edition; clear removes both records', () => {
    const storage=makeStorage(), first=createMusicPositionStore(()=>storage);
    first.write('before',midnight,43.25); first.writeSequence('before',midnight,4,36,0);
    const next=createMusicPositionStore(()=>storage);
    assert.equal(next.read('before',midnight),43.25);
    assert.equal(next.read('countdown',midnight),0);
    assert.equal(next.readSequence('after',midnight),null);
    assert.equal(next.readSequence('before',midnight+365*86400000),null);
    assert.equal(next.readSequence('before',midnight).step,4);
    next.clear(); assert.equal(first.read('before',midnight),0); assert.equal(first.readSequence('before',midnight),null);
});

test('pausing from the banner keeps the track and remaining quiet interval', async () => {
    const p = makePage();
    await p.run('toggleMusic(true)');
    await p.end();
    p.music.currentTime = 27.5;
    p.run('pauseMusic()');
    assert.equal(p.context.musicEnabled, false);
    assert.equal(p.music.paused, true);
    assert.equal(p.context.musicPhaseTimer, 0);
    await p.run('toggleMusic(true)');
    assert.equal(p.context.musicTrack, 'before');
    assert.equal(p.music.currentTime, 27.5);
    await p.end();
    p.context.gapUntil = Date.now() + 2400;
    p.run('pauseMusic()');
    assert.equal(p.context.gapTimer, 0);
    const count = p.requests.length;
    await p.run('toggleMusic(true)');
    assert.equal(p.context.cycleStep, 2);
    assert.equal(p.requests.length, count);
    assert.ok(p.timers.get(p.context.gapTimer).delay <= 2400);
});

test('the combined banner toggle controls both preferences and updates its accessible label', () => {
    const effects = readFileSync(new URL('../pages/js/special-day-effects.js', import.meta.url), 'utf8');
    const functions = ['syncBannerToggle', 'createEffectsToggle'].map((name, i) => {
        const start = effects.indexOf('    function ' + name + '(');
        const end = effects.indexOf(i === 0 ? '    function syncBannerToggles(' : '    function showChristmasSnowfall(', start);
        return effects.slice(start, end);
    }).join('\n');
    const prefs = new Map(), events = [], classes = new Set(), attributes = {};
    const button = {dataset:{}, append(){}, setAttribute(key,value){attributes[key]=value;}, addEventListener(name,fn){this[name]=fn;}};
    const ctx = vm.createContext({
        root: {classList:{contains:key=>classes.has(key), toggle(key,force){if(force)classes.add(key);else classes.delete(key);}}},
        document:{createElement:()=>button},
        localStorage:{setItem:(key,value)=>prefs.set(key,value)}, FX_KEY:'ullms-festive-effects', MUSIC_KEY:'ullms-festive-music',
        window:{dispatchEvent:event=>events.push(event)}, CustomEvent:class {constructor(type,options){this.type=type;this.detail=options.detail;}},
        markup:()=>null, bannerMusicEnabled:true
    });
    vm.runInContext(functions + '\ncreateEffectsToggle(true)',ctx);
    assert.equal(attributes['aria-label'],'Pause festive animations and music');
    button.click();
    assert.equal(prefs.get('ullms-festive-effects'),'off');
    assert.equal(prefs.get('ullms-festive-music'),'off');
    assert.equal(events[0].detail.enabled,false);
    assert.equal(attributes['aria-pressed'],'true');
    button.click();
    assert.equal(prefs.get('ullms-festive-effects'),'on');
    assert.equal(prefs.get('ullms-festive-music'),'on');
    assert.equal(attributes['aria-label'],'Pause festive animations and music');
    // Other occasions retain their animation-only action.
    events.length=0;
    vm.runInContext('createEffectsToggle(false)',ctx);
    button.click();
    assert.equal(events.length,1);
    assert.equal(events[0].type,'ullms:special-theme-effects');
});
