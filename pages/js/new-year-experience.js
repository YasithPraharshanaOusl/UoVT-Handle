// The shared banner owns the real Colombo clock. Simulations only update the admin panel.

import { selectNewYearTrack } from './new-year-music-clock.js';
import { createMusicPositionStore } from './new-year-music-position.js?v=sequence-1';
import { MUSIC_BREAK_MS, sequenceAsset, nextSequenceStep, isSequenceBreak } from './new-year-music-sequence.js';

const q = (root, selector) => root.querySelector(selector);

export function mountNewYearExperience(event, adminPreview, banner, now = Date.now) {
    if (window.ullmsNewYearExperience || event.id !== 'new-year') return;
    const root = document.documentElement;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const clock = q(banner, '.special-day-countdown');
    const art = document.createElement('div');
    art.className = 'ny-sky';
    art.setAttribute('aria-hidden', 'true');
    const canvas = document.createElement('canvas');
    art.append(canvas);
    const ctx = canvas.getContext('2d');
    let hero, toolbar, toolbarResizeHandler, frame, timer, simTimer, last, w, h, palette, rocket;
    let paused = false, inView = true, ambient = true, side = false, soundEnabled = true, audioContext = null, musicTimers = [], finaleTimer = 0, parts = [], goldParticles = [], goldSpawn = 0;
    // Initialize countdown nodes before any event or finale callback can access them.
    let countdownOverlay = null, countdownNode = null;
    // Audio starts automatically when permitted; a saved Off choice prevents loading.
    const music = new Audio();
    music.preload = 'none';
    music.crossOrigin = 'anonymous'; // Required for Web Audio frequency analysis of the cross-origin Tigris stream.
    music.loop = true;
    let musicBaseVolume = 0.42;
    try { const saved = localStorage.getItem('ullms-festive-volume'); if (saved !== null && saved.trim() && Number.isFinite(Number(saved))) musicBaseVolume = Math.min(1, Math.max(0, Number(saved))); } catch {}
    music.volume = musicBaseVolume;
    let musicButton = null, musicPlaying = false, musicFadeTimer = 0, musicPending = false, musicError = false, musicRequest = 0;
    let musicEnabled = false, musicTrack = null, musicPhaseTimer = 0, musicRetry = 0, musicWaitingForGesture = false, musicAutoStarted = false;
    const MUSIC_KEY = 'ullms-festive-music';
    const musicPosition = createMusicPositionStore(() => sessionStorage);
    let pendingMusicSeek = null, lastMusicCheckpoint = 0;
    let cyclePhase = null, cycleStep = 0, cyclePosition = 0, cycleRemaining = 0;
    let sourcePhase = null, sourceStep = -1, gapTimer = 0, gapUntil = 0;
    let previewTrack = null, previewHadMusic = false, previewGeneration = 0;
    const getMusicState = () => ({ enabled: musicEnabled, playing: !music.paused && musicPlaying, pending: musicPending, waitingForGesture: musicWaitingForGesture, volume: musicBaseVolume, error: musicError, track: musicTrack, intermission: musicEnabled && gapUntil > 0 });
    const publishMusicState = () => window.dispatchEvent(new CustomEvent('ullms:special-theme-music-state', { detail: getMusicState() }));
    function setMusicVolume(value) {
        if (!Number.isFinite(value)) return;
        musicBaseVolume = Math.min(1, Math.max(0, value));
        if (!musicFadeTimer) music.volume = musicBaseVolume;
        try { localStorage.setItem('ullms-festive-volume', String(musicBaseVolume)); } catch {}
        publishMusicState();
    }
    function fadeOutMusic(duration = 900) {
        clearInterval(musicFadeTimer);
        if (music.paused) return;
        const startVolume = music.volume;
        const startedAt = performance.now();
        musicFadeTimer = setInterval(() => {
            const progress = Math.min(1, (performance.now() - startedAt) / duration);
            music.volume = Math.max(0, startVolume * (1 - progress));
            if (progress >= 1) {
                clearInterval(musicFadeTimer);
                musicFadeTimer = 0;
                music.pause();
                music.volume = musicBaseVolume;
            }
        }, 20);
    }
    function realMusicPhase() { return selectNewYearTrack(now(), event.countdownAt); }
    function desiredMusicTrack() {
        return previewTrack || sequenceAsset(cyclePhase, cycleStep);
    }
    function saveMusicPosition(force = false) {
        if (adminPreview || previewTrack || !musicEnabled || !cyclePhase) return;
        const timestamp = Date.now();
        if (!force && timestamp - lastMusicCheckpoint < 2000) return;
        if (isSequenceBreak(cyclePhase, cycleStep)) {
            if (gapUntil) cycleRemaining = Math.max(0, gapUntil - timestamp);
        } else if (sourcePhase === cyclePhase && sourceStep === cycleStep && !musicPending &&
            !musicWaitingForGesture && !pendingMusicSeek && music.readyState >= 1 && Number.isFinite(music.currentTime)) {
            cyclePosition = music.currentTime;
        }
        musicPosition.writeSequence(cyclePhase, event.countdownAt, cycleStep, cyclePosition, cycleRemaining);
        lastMusicCheckpoint = timestamp;
    }
    function applyMusicSeek() {
        if (!pendingMusicSeek || pendingMusicSeek.request !== musicRequest || music.readyState < 1) return;
        const position = pendingMusicSeek.position;
        pendingMusicSeek = null;
        const duration = music.duration;
        const target = Number.isFinite(duration) && duration > 0 ? position % duration : position;
        if (Math.abs(music.currentTime - target) > .15) {
            try { music.currentTime = target; } catch {}
        }
    }
    function clearMusicGap() {
        clearTimeout(gapTimer);
        gapTimer = 0;
        gapUntil = 0;
    }
    function resetMusicSource() {
        ++musicRequest;
        pendingMusicSeek = null;
        sourcePhase = null;
        sourceStep = -1;
        musicTrack = null;
        musicPending = false;
        musicPlaying = false;
        music.pause();
        music.removeAttribute('src');
        music.load();
    }
    function pauseMusic() {
        // Checkpoint the current track or remaining silence before releasing the source.
        saveMusicPosition(true);
        stopMusic();
    }
    function stopMusic() {
        musicEnabled = false;
        musicWaitingForGesture = false;
        clearMusicGap();
        clearInterval(musicPhaseTimer);
        musicPhaseTimer = 0;
        clearInterval(musicFadeTimer);
        musicFadeTimer = 0;
        resetMusicSource();
        musicError = false;
        publishMusicState();
    }
    function setCycle(phase, step = 0, position = 0, remaining = MUSIC_BREAK_MS) {
        clearMusicGap();
        cyclePhase = phase;
        cycleStep = step;
        cyclePosition = position;
        cycleRemaining = isSequenceBreak(phase, step) ? remaining : 0;
    }
    function restoreCycle() {
        const phase = realMusicPhase();
        const saved = musicPosition.readSequence(phase, event.countdownAt);
        if (saved) setCycle(phase, saved.step, saved.position, saved.remaining);
        else {
            // Migrate any in-flight music-only cursor on the same phase once.
            const oldPosition = musicPosition.read(phase, event.countdownAt);
            setCycle(phase, phase !== 'countdown' && oldPosition > 0 ? 1 : 0, oldPosition);
        }
    }
    function advanceMusicCycle() {
        if (!musicEnabled || previewTrack || cyclePhase === 'countdown') return;
        const phase = realMusicPhase();
        if (phase !== cyclePhase) { syncMusicPhase(); return; }
        setCycle(phase, nextSequenceStep(cycleStep));
        // Mark the new round before starting playback, so navigation in a loading step is safe.
        saveMusicPosition(true);
        void startMusicStep();
    }
    function startMusicGap() {
        clearMusicGap();
        resetMusicSource();
        musicError = false;
        musicWaitingForGesture = false;
        gapUntil = Date.now() + cycleRemaining;
        publishMusicState();
        saveMusicPosition(true);
        gapTimer = setTimeout(() => {
            clearMusicGap();
            if (musicEnabled) advanceMusicCycle();
        }, cycleRemaining);
        return Promise.resolve(false);
    }
    function startMusicStep() {
        const track = desiredMusicTrack();
        return track ? playMusicTrack(track) : startMusicGap();
    }
    async function playMusicTrack(track, retry = 0) {
        if (!track || !musicEnabled) return false;
        clearMusicGap();
        const request = ++musicRequest;
        const position = previewTrack ? 0 : cyclePosition;
        pendingMusicSeek = position > 0 ? { request, position } : null;
        sourcePhase = cyclePhase;
        sourceStep = cycleStep;
        musicTrack = track;
        musicRetry = retry;
        musicPending = true;
        musicWaitingForGesture = false;
        musicError = false;
        musicPlaying = false;
        clearInterval(musicFadeTimer);
        musicFadeTimer = 0;
        music.volume = musicBaseVolume;
        music.loop = track === 'countdown' || Boolean(previewTrack);
        music.src = '/api/seasonal-music?track=' + track + '&attempt=' + request;
        if (pendingMusicSeek) {
            try { music.currentTime = position; } catch {}
        }
        publishMusicState();
        try {
            await music.play();
            if (request !== musicRequest || !musicEnabled) return false;
            musicPending = false;
            musicPlaying = !music.paused;
            publishMusicState();
            return musicPlaying;
        } catch (error) {
            if (request !== musicRequest || !musicEnabled) return false;
            if (error?.name !== 'NotAllowedError' && retry < 2 && track === desiredMusicTrack()) return playMusicTrack(track, retry + 1);
            musicPending = false;
            musicPlaying = false;
            musicWaitingForGesture = error?.name === 'NotAllowedError';
            musicError = !musicWaitingForGesture;
            if (musicError && !previewTrack && (track === 'voice-si' || track === 'voice-en')) { advanceMusicCycle(); return false; }
            publishMusicState();
            return false;
        }
    }
    function syncMusicPhase() {
        if (!musicEnabled) return;
        if (previewTrack) {
            if (!musicWaitingForGesture && previewTrack !== musicTrack) void playMusicTrack(previewTrack);
            return;
        }
        const phase = realMusicPhase();
        if (phase !== cyclePhase) {
            const previous = cyclePhase;
            // Countdown pre-empts narration and breaks. The new year starts with after music immediately.
            setCycle(phase, previous === 'countdown' && phase === 'after' ? 1 : 0);
            saveMusicPosition(true);
            if (musicWaitingForGesture) {
                resetMusicSource();
                publishMusicState();
            } else void startMusicStep();
        } else if (gapUntil && Date.now() >= gapUntil) {
            clearMusicGap();
            advanceMusicCycle();
        }
    }
    function toggleMusic(forcePlay = false) {
        if (!forcePlay && musicEnabled && !musicError) {
            stopMusic();
            return Promise.resolve(false);
        }
        musicEnabled = true;
        if (!musicPhaseTimer) musicPhaseTimer = setInterval(syncMusicPhase, 1000);
        if (!previewTrack) restoreCycle();
        return startMusicStep();
    }
    function defaultMusicEnabled() {
        try { return localStorage.getItem(MUSIC_KEY) !== 'off'; } catch { return true; }
    }
    function startDefaultMusic() {
        if (adminPreview || musicAutoStarted || document.visibilityState === 'hidden') return;
        musicAutoStarted = true;
        if (defaultMusicEnabled()) void toggleMusic(true);
    }
    function onMusicGesture(event) {
        if (!event.isTrusted || !musicEnabled || !musicWaitingForGesture) return;
        // A user deliberately switching music off must never be treated as consent to play.
        if (event.target?.closest?.('.site-pref-music-controls, .christmas-fx-toggle')) return;
        if (event.type === 'keydown' && (event.repeat || !['Enter', ' '].includes(event.key))) return;
        void startMusicStep();
    }
    function onMusicVisibility() {
        if (document.visibilityState === 'hidden') saveMusicPosition(true);
        else { startDefaultMusic(); syncMusicPhase(); }
    }
    function onMusicPageHide() {
        saveMusicPosition(true);
        // Prevent two documents from playing simultaneously during a transition.
        stopMusic();
    }
    function onMusicPageShow(event) {
        if (!event.persisted) return;
        // Back/forward cache restores an old document; read the latest tab cursor.
        musicAutoStarted = false;
        startDefaultMusic();
    }
    function onMusicTimeUpdate() {
        if (!musicFadeTimer && Number.isFinite(music.currentTime)) {
            const fadeOut = !music.loop && Number.isFinite(music.duration) ? Math.max(0, Math.min(1, (music.duration - music.currentTime) / .65)) : 1;
            music.volume = musicBaseVolume * fadeOut;
        }
        saveMusicPosition();
    }
    function onMusicEnded() {
        if (!musicEnabled || musicPending || previewTrack || cyclePhase === 'countdown' || !music.ended) return;
        advanceMusicCycle();
    }
    music.addEventListener('ended', onMusicEnded);
    music.addEventListener('loadedmetadata', applyMusicSeek);
    music.addEventListener('timeupdate', onMusicTimeUpdate);
    music.addEventListener('play', () => { window.dispatchEvent(new CustomEvent('ullms:special-theme-audio', { detail: { audio: music, active: true } })); musicPlaying = true; if (musicButton) { musicButton.textContent = '♫ Music: On'; musicButton.setAttribute('aria-pressed','true'); } publishMusicState(); });
    music.addEventListener('pause', () => { window.dispatchEvent(new CustomEvent('ullms:special-theme-audio', { detail: { audio: music, active: false } })); musicPlaying = false; if (musicButton) { musicButton.textContent = '♫ Play music'; musicButton.setAttribute('aria-pressed','false'); } publishMusicState(); });
    music.addEventListener('error', () => {
        if (!musicEnabled || !musicTrack || musicPending || musicWaitingForGesture || !music.error) return;
        saveMusicPosition(true);
        if (musicRetry < 2) void playMusicTrack(desiredMusicTrack(), musicRetry + 1);
        else if (!previewTrack && (musicTrack === 'voice-si' || musicTrack === 'voice-en')) advanceMusicCycle();
        else { musicError = true; musicPlaying = false; publishMusicState(); }
    });
    const onMusicRequest = event => {
        const enabled = event.detail?.enabled === true;
        musicAutoStarted = true;
        try { localStorage.setItem(MUSIC_KEY, enabled ? 'on' : 'off'); } catch {}
        if (enabled) {
            if (!musicEnabled || musicError || musicWaitingForGesture) toggleMusic(true);
        } else {
            previewHadMusic = false;
            pauseMusic();
        }
    };
    window.addEventListener('ullms:special-theme-music', onMusicRequest);
    window.addEventListener('pagehide', onMusicPageHide);
    window.addEventListener('pageshow', onMusicPageShow);
    document.addEventListener('visibilitychange', onMusicVisibility);
    document.addEventListener('click', onMusicGesture);
    document.addEventListener('keydown', onMusicGesture);
    clock?.addEventListener('ny-midnight', syncMusicPhase);


    const active = () => hero && inView && !paused && !motion.matches &&
        document.visibilityState !== 'hidden' && !root.classList.contains('festive-effects-off');

    function draw(now) {
        frame = 0;
        if (!active()) return;
        if (now - last >= 32 || !last) {
            const dt = Math.min(50, now - last || 32) / 1000;
            last = now;
            ctx.clearRect(0, 0, w, h);
            // A restrained, continuous gold-dust layer; independent from one-shot fireworks.
            if (ambient && active()) {
                goldSpawn += dt;
                while (goldSpawn >= .13 && goldParticles.length < (w < 600 ? 20 : 42)) {
                    goldSpawn -= .13;
                    goldParticles.push({
                        x: Math.random() * w,
                        y: -3 - Math.random() * 12,
                        radius: .65 + Math.random() * 1.45,
                        speed: 10 + Math.random() * 19,
                        drift: (Math.random() - .5) * 8,
                        phase: Math.random() * Math.PI * 2,
                        twinkle: 1.2 + Math.random() * 2.2,
                        age: 0
                    });
                }
            }
            goldParticles = goldParticles.filter(p => {
                p.age += dt;
                p.y += p.speed * dt;
                p.x += (p.drift + Math.sin(p.age * p.twinkle + p.phase) * 3) * dt;
                if (p.y > h + 5) return false;
                const shimmer = .42 + (Math.sin(p.age * p.twinkle + p.phase) + 1) * .25;
                ctx.globalAlpha = shimmer;
                ctx.fillStyle = p.radius > 1.55 ? palette[2] : palette[0];
                ctx.shadowColor = palette[0];
                ctx.shadowBlur = p.radius > 1.55 ? 9 : 5;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
                ctx.fill();
                ctx.shadowBlur = 0;
                return true;
            });
            ctx.globalAlpha = 1;
            if (rocket) {
                rocket.t += dt;
                const progress = Math.min(1, rocket.t / .78);
                const x = w * rocket.at + Math.sin(progress * Math.PI) * 12;
                const y = h * (1 - .74 * progress);
                ctx.globalAlpha = .85;
                ctx.strokeStyle = palette[0];
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.lineTo(x - 4, Math.min(h, y + 25));
                ctx.stroke();
                if (progress >= 1) {
                    burst(rocket.at, false, false);
                    rocket = null;
                }
            }
            parts = parts.filter(p => {
                p.t += dt;
                if (p.t >= p.life) return false;
                const x = p.x, y = p.y;
                p.vy += dt * 42;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                ctx.globalAlpha = (1 - p.t / p.life) ** 1.4;
                ctx.strokeStyle = p.color;
                ctx.lineWidth = p.paper ? 3 : 1.45;
                ctx.beginPath();
                ctx.moveTo(p.x, p.y);
                if (p.paper) ctx.lineTo(p.x + 5*Math.sin(p.t*9), p.y + 4);
                else ctx.lineTo(x + (x-p.x)*2, y + (y-p.y)*2);
                ctx.stroke();
                return true;
            });
        }
        if (parts.length || rocket || (ambient && active())) frame = requestAnimationFrame(draw);
    }

    function burst(at, paper = false, schedule = true) {
        if (!ctx || !active()) return;
        const n = w < 600 ? 18 : 42;
        for (let i = 0; i < n && parts.length < 144; i++) {
            const a = i * 2 * Math.PI / n;
            const speed = (i % 2 ? 1 : .62) * Math.min(158, w*.16, h*.48);
            parts.push({ x: w*at, y: h*(at < .5 ? .31 : .24), t: 0,
                vx: Math.cos(a)*speed, vy: Math.sin(a)*speed - 16,
                color: palette[i%3], paper, life: paper ? 2.3 : 1.55 });
        }
        if (schedule && !frame) { last = 0; frame = requestAnimationFrame(draw); }
    }
    function fireworks() { burst(.74); burst(.92); }
    function confetti() { burst(.08, true); burst(.87, true); }
    function playTone(frequency, duration, type = 'sine', volume = .08, endFrequency = frequency) {
        if (!soundEnabled || !audioContext || audioContext.state !== 'running') return;
        const now = audioContext.currentTime;
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(frequency, now);
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(30,endFrequency), now + duration);
        gain.gain.setValueAtTime(.0001, now);
        gain.gain.exponentialRampToValueAtTime(volume, now + Math.min(.025,duration/3));
        gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
        oscillator.connect(gain).connect(audioContext.destination);
        oscillator.start(now);
        oscillator.stop(now + duration + .02);
    }
    function countdownTick(value) {
        if (!soundEnabled) return;
        const base = value === 0 ? 880 : 420 + (10 - value) * 34;
        playTone(base, value === 0 ? .85 : .16, 'sine', value === 0 ? .13 : .055, base * (value === 0 ? 1.8 : 1.12));
        if (value === 0) {
            setTimeout(() => playTone(1320,.95,'sine',.09,1760),110);
            setTimeout(() => playTone(1760,1.15,'triangle',.055,1320),260);
        }
    }
    function fireworksSound() {
        if (!soundEnabled) return;
        playTone(115,.48,'sawtooth',.045,48);
        setTimeout(() => playTone(620,.72,'triangle',.055,180),100);
        setTimeout(() => playTone(1040,.9,'sine',.045,480),155);
    }
    // Original, royalty-free synthesized cinematic New Year theme (no external recording).
    function startPremiereMusic() {
        if (!soundEnabled || !audioContext || audioContext.state !== 'running') return;
        stopPremiereMusic();
        const chords = [
            [261.63,329.63,392.00,493.88],
            [220.00,261.63,329.63,392.00],
            [174.61,220.00,261.63,349.23],
            [196.00,246.94,293.66,392.00]
        ];
        const melody = [523.25,587.33,659.25,783.99,659.25,587.33,523.25,493.88];
        const startAt = audioContext.currentTime + .08;
        const beat = .48;
        chords.forEach((chord, ci) => chord.forEach((hz, ni) => {
            const osc=audioContext.createOscillator(), gain=audioContext.createGain(), filter=audioContext.createBiquadFilter();
            osc.type='sine'; osc.frequency.value=hz; filter.type='lowpass'; filter.frequency.value=900;
            const at=startAt+ci*beat*4;
            gain.gain.setValueAtTime(.0001,at); gain.gain.linearRampToValueAtTime(.018,at+.45);
            gain.gain.setValueAtTime(.014,at+1.35); gain.gain.exponentialRampToValueAtTime(.0001,at+1.9);
            osc.connect(filter).connect(gain).connect(audioContext.destination); osc.start(at); osc.stop(at+2);
        }));
        melody.forEach((hz,i) => {
            const at=startAt+i*beat*.5, osc=audioContext.createOscillator(), gain=audioContext.createGain();
            osc.type='triangle'; osc.frequency.setValueAtTime(hz,at);
            gain.gain.setValueAtTime(.0001,at); gain.gain.linearRampToValueAtTime(.045,at+.025);
            gain.gain.exponentialRampToValueAtTime(.0001,at+.42);
            osc.connect(gain).connect(audioContext.destination); osc.start(at); osc.stop(at+.45);
        });
        // Gentle pulse under the final seconds.
        for(let i=0;i<10;i++){
            const id=setTimeout(()=>playTone(82.41,.22,'sine',.035,65),i*950);
            musicTimers.push(id);
        }
    }
    function stopPremiereMusic() {
        musicTimers.forEach(clearTimeout); musicTimers=[];
        clearInterval(finaleTimer); finaleTimer=0;
    }
    function launchFinale() {
        midnight();
        clearInterval(finaleTimer);
        let count=0;
        finaleTimer=setInterval(()=>{
            if(!countdownOverlay?.isConnected || count++>8){clearInterval(finaleTimer);finaleTimer=0;return;}
            burst(.18+Math.random()*.64,false);
            if(count%2===0) burst(.12+Math.random()*.76,true);
            fireworksSound();
        },520);
    }
    function midnight() { fireworks(); confetti(); fireworksSound(); }
    function pulse() {
        if (!active() || !ambient) return;
        rocket = { at: side ? .73 : .91, t: 0 };
        side = !side;
        if (!frame) { last = 0; frame = requestAnimationFrame(draw); }
        timer = setTimeout(pulse, w < 600 ? 8500 : 4400);
    }
    function sync() {
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        frame = 0;
        parts = [];
        goldParticles = [];
        goldSpawn = 0;
        rocket = null;
        ctx?.clearRect(0,0,w || 0,h || 0);
        art.classList.toggle('ny-still', !active() || !ambient);
        if (!active() || !ctx) return;
        const css = getComputedStyle(art);
        palette = ['--ny-gold','--ny-ice','--ny-light'].map(key => css.getPropertyValue(key).trim());
        if (ambient) {
            timer = setTimeout(pulse, 650);
            last = 0;
            if (!frame) frame = requestAnimationFrame(draw);
        }
    }
    function resize() {
        const scale = Math.min(window.devicePixelRatio || 1, 1.5);
        w = art.clientWidth;
        h = art.clientHeight;
        canvas.width = Math.round(w*scale);
        canvas.height = Math.round(h*scale);
        ctx?.setTransform(scale,0,0,scale,0,0);
        sync();
    }
    const io = window.IntersectionObserver && new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        sync();
    });
    const ro = window.ResizeObserver && new ResizeObserver(resize);
    function attach() {
        const next = banner.isConnected ? banner : null;
        if (hero === next && art.isConnected) return;
        io?.disconnect();
        hero = next;
        if (!hero) { sync(); return; }
        hero.append(art);
        io?.observe(hero);
        resize();
    }
    const changes = new MutationObserver(sync);
    changes.observe(root,{attributes:true,attributeFilter:['class','data-theme','data-tone','data-ny-preview-skin']});
    ro?.observe(art);
    if (!ro) window.addEventListener('resize',resize);
    motion.addListener(sync);
    document.addEventListener('visibilitychange',sync);
    clock?.addEventListener('ny-midnight',midnight);
    attach();
 if(adminPreview&&document.documentElement.dataset.specialDayPreview==='admin'){
  toolbar=document.createElement('aside');toolbar.className='ny-admin-toolbar';toolbar.setAttribute('aria-label','Authorized New Year preview controls');
  toolbar.innerHTML='<div class="ny-admin-toolbar__heading"><span>✦ New Year preview</span><b>ADMIN</b><button type="button" data-ny-collapse aria-expanded="true" aria-label="Collapse controls">−</button></div><div class="ny-admin-toolbar__actions"><button type="button" data-ny-action="countdown-30">Test 30s countdown</button><button type="button" data-ny-action="countdown-60">Test 60s countdown</button><button type="button" data-ny-action="midnight">Test midnight</button><button type="button" data-ny-action="banner-arrival">Test welcome banner</button><button type="button" data-ny-action="fireworks">Fireworks FX</button><button type="button" data-ny-action="confetti">Confetti</button><button type="button" data-ny-action="sound" aria-pressed="true">Sound: On</button><button type="button" data-ny-action="ambient">Golden particles</button><button type="button" data-ny-action="pause">Pause effects</button><button type="button" data-ny-action="reset">Reset preview</button><label>Theme <select data-ny-skin><option value="auto">Current</option><option value="light">Light</option><option value="dark">Dark</option><option value="night">Night</option></select></label></div><p role="status" aria-live="polite">Authorized preview · simulations do not change the real schedule.</p>';
  document.body.append(toolbar);

    // Drag only from the title text so controls remain clickable and selectable.
    const dragHandle = q(toolbar,'.ny-admin-toolbar__heading > span');
    dragHandle.setAttribute('title','Drag to move preview panel');
    dragHandle.setAttribute('aria-label','Drag to move preview panel');
    let drag = null;
    const clampToolbar = () => {
        if (!toolbar.isConnected || !toolbar.style.top) return;
        const rect = toolbar.getBoundingClientRect();
        const left = Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8));
        const top = Math.max(8, Math.min(rect.top, window.innerHeight - rect.height - 8));
        toolbar.style.left = left + 'px';
        toolbar.style.top = top + 'px';
    };
    dragHandle.addEventListener('pointerdown', e => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        const rect = toolbar.getBoundingClientRect();
        drag = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, left: rect.left, top: rect.top };
        toolbar.style.left = rect.left + 'px';
        toolbar.style.top = rect.top + 'px';
        toolbar.style.right = 'auto';
        toolbar.style.bottom = 'auto';
        dragHandle.classList.add('is-dragging');
        dragHandle.setPointerCapture(e.pointerId);
        e.preventDefault();
    });
    dragHandle.addEventListener('pointermove', e => {
        if (!drag || drag.pointerId !== e.pointerId) return;
        const rect = toolbar.getBoundingClientRect();
        const left = Math.max(8, Math.min(drag.left + e.clientX - drag.x, window.innerWidth - rect.width - 8));
        const top = Math.max(8, Math.min(drag.top + e.clientY - drag.y, window.innerHeight - rect.height - 8));
        toolbar.style.left = left + 'px';
        toolbar.style.top = top + 'px';
    });
    const stopDrag = e => {
        if (!drag || (e && drag.pointerId !== e.pointerId)) return;
        drag = null;
        dragHandle.classList.remove('is-dragging');
    };
    dragHandle.addEventListener('pointerup', stopDrag);
    dragHandle.addEventListener('pointercancel', stopDrag);
    toolbarResizeHandler = clampToolbar;
    window.addEventListener('resize', toolbarResizeHandler);
    const status = q(toolbar,'p');
    const toggle = q(toolbar,'[data-ny-action="pause"]');
    function showCountdownNumber(value) {
        if (!countdownOverlay) {
            countdownOverlay = document.createElement('div');
            countdownOverlay.className = 'ny-countdown-overlay';
            countdownOverlay.setAttribute('role','status');
            countdownOverlay.setAttribute('aria-live','assertive');
            countdownOverlay.innerHTML = '<div class="ny-countdown-orbit" aria-hidden="true"></div><div class="ny-finale-effects" aria-hidden="true"><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><i class="ny-finale-petal"></i><span class="ny-finale-shot ny-finale-shot--label-left"></span><span class="ny-finale-shot ny-finale-shot--label-right"></span><span class="ny-finale-shot ny-finale-shot--corner-left"></span><span class="ny-finale-shot ny-finale-shot--corner-right"></span></div><div class="ny-countdown-content"><span class="ny-countdown-kicker">A NEW BEGINNING</span><strong class="ny-countdown-number"></strong><span class="ny-countdown-caption">GET READY TO CELEBRATE</span></div>';
            document.body.append(countdownOverlay);
            countdownNode = q(countdownOverlay,'.ny-countdown-number');
        }
        countdownOverlay.classList.toggle('is-new-year-go', value === 'go');
        countdownOverlay.classList.remove('is-entering');
        countdownNode.textContent = value === 'go' ? 'HAPPY NEW YEAR' : String(value).padStart(2,'0');
        countdownOverlay.setAttribute('aria-label', value === 'go' ? 'Happy New Year' : String(value));
        void countdownNode.offsetWidth;
        countdownOverlay.classList.add('is-entering');
    }
    function simulate(seconds) {
        // The click on a countdown control is a user gesture, so browsers allow audio playback.
        if (!previewTrack) { saveMusicPosition(true); previewHadMusic = musicEnabled; }
        const generation = ++previewGeneration;
        previewTrack = 'countdown';
        toggleMusic(true);

        clearInterval(simTimer);
        let left = seconds;
        showCountdownNumber(left);
        status.textContent = 'Full-screen countdown · ' + left;
        simTimer = setInterval(() => {
            left -= 1;
            if (left >= 0) {
                showCountdownNumber(left);
                status.textContent = 'Full-screen countdown · ' + left;
                return;
            }
            clearInterval(simTimer);
            showCountdownNumber('go');
            previewTrack = 'after';
            syncMusicPhase();
            status.textContent = 'Happy New Year! · සුබ නව වසරක් වේවා! · இனிய புத்தாண்டு நல்வாழ்த்துகள்!';
            launchFinale();
            setTimeout(() => {
                if (generation !== previewGeneration) return;
                countdownOverlay?.classList.add('is-leaving');
                if (!previewHadMusic && musicEnabled) fadeOutMusic(900);
                setTimeout(() => {
                    if (generation !== previewGeneration) return;
                    countdownOverlay?.remove(); countdownOverlay = null; countdownNode = null;
                    stopPremiereMusic();
                    previewTrack = null;
                    if (previewHadMusic && musicEnabled) toggleMusic(true);
                    else stopMusic();
                }, 900);
            }, 2200);
        },1000);
    }
    toolbar.addEventListener('click', e => {
        const b = e.target.closest('[data-ny-action]');
        if (!b) return;
        if (!audioContext && (window.AudioContext || window.webkitAudioContext)) {
            const AudioCtor = window.AudioContext || window.webkitAudioContext;
            audioContext = new AudioCtor();
        }
        if (audioContext?.state === 'suspended') audioContext.resume().catch(() => {});
        switch (b.dataset.nyAction) {
            case 'sound':
                soundEnabled = !soundEnabled;
                if (!soundEnabled) stopPremiereMusic();
                b.textContent = soundEnabled ? 'Sound: On' : 'Sound: Off';
                b.setAttribute('aria-pressed',String(soundEnabled));
                status.textContent = soundEnabled ? 'Sound effects enabled.' : 'Sound effects muted.';
                break;
            case 'countdown-30': simulate(30); break;
            case 'countdown-60': simulate(60); break;
            case 'midnight': simulate(0); break;
            case 'banner-arrival':
                if (clock) {
                    clock.dispatchEvent(new Event('ny-preview-arrival'));
                    status.textContent = 'Welcome banner preview · real New Year schedule unchanged. Refresh preview to restore the live countdown.';
                } else {
                    status.textContent = 'New Year banner countdown is not available on this page.';
                }
                break;
            case 'fireworks': fireworks(); break;
            case 'confetti': confetti(); break;
            case 'ambient': ambient = !ambient; sync(); break;
            case 'pause': paused = !paused; sync(); break;
            case 'reset':
                clearInterval(simTimer);
                ++previewGeneration;
                if (previewTrack) { previewTrack = null; if (previewHadMusic && musicEnabled) toggleMusic(true); else stopMusic(); }
                countdownOverlay?.remove(); countdownOverlay = null; countdownNode = null;
                status.textContent = 'Preview reset · real event schedule unchanged.';
                q(toolbar,'select').value = 'auto';
                delete root.dataset.nyPreviewSkin;
                paused = false;
                ambient = true;
                sync();
        }
        toggle.textContent = paused ? 'Resume effects' : 'Pause effects';
        q(toolbar,'[data-ny-action="ambient"]').setAttribute('aria-pressed', String(ambient));
    });
  q(toolbar,'[data-ny-collapse]').addEventListener('click',e=>{const c=toolbar.classList.toggle('is-collapsed');e.currentTarget.textContent=c?'+':'−';e.currentTarget.setAttribute('aria-expanded',String(!c));});
  q(toolbar,'[data-ny-skin]').addEventListener('change',e=>{if(e.target.value==='auto')delete document.documentElement.dataset.nyPreviewSkin;else document.documentElement.dataset.nyPreviewSkin=e.target.value;});
 }
    window.ullmsNewYearExperience = { getMusicState, setMusicVolume, destroy() {
        ++previewGeneration;
        saveMusicPosition(true);
        stopMusic();
        music.removeEventListener('ended', onMusicEnded);
        music.removeEventListener('loadedmetadata', applyMusicSeek);
        music.removeEventListener('timeupdate', onMusicTimeUpdate);
        window.removeEventListener('pagehide', onMusicPageHide);
        window.removeEventListener('pageshow', onMusicPageShow);
        window.removeEventListener('ullms:special-theme-music', onMusicRequest);
        document.removeEventListener('visibilitychange', onMusicVisibility);
        document.removeEventListener('click', onMusicGesture);
        document.removeEventListener('keydown', onMusicGesture);
        clock?.removeEventListener('ny-midnight', syncMusicPhase);
        clearTimeout(timer);
        clearInterval(simTimer);
        stopPremiereMusic();
        clearInterval(musicFadeTimer);
        musicFadeTimer = 0;
        music.pause();
        music.removeAttribute('src');
        music.load();
        cancelAnimationFrame(frame);
        changes.disconnect();
        io?.disconnect();
        ro?.disconnect();
        motion.removeListener(sync);
        window.removeEventListener('resize',resize);
        document.removeEventListener('visibilitychange',sync);
        clock?.removeEventListener('ny-midnight',midnight);
        art.remove();
        if (toolbarResizeHandler) window.removeEventListener('resize', toolbarResizeHandler);
        toolbar?.remove();
        countdownOverlay?.remove();
        countdownOverlay = null;
        countdownNode = null;
        if (audioContext) { audioContext.close().catch(() => {}); audioContext = null; }
        delete root.dataset.nyPreviewSkin;
        delete window.ullmsNewYearExperience;
        window.dispatchEvent(new CustomEvent('ullms:special-theme-music-state', { detail: null }));
    }};
    publishMusicState();
    startDefaultMusic();
}
