// Poll load model: 150 open chat panels, using the real wait rule from pages/js/support-widget.js and the real session memory.
// Run:  node tests/load/poll-load.js [widgets=150] [seconds=600]      (no database, no browser, no extra package)
// Mix of panels (an assumption you can change below): 10 % in an active chat, 30 % waiting for staff, 60 % quiet.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createSessionCache } from '../../lib/session-cache.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export function loadPollDelay() {
    const source = fs.readFileSync(path.join(root, 'pages/js/support-widget.js'), 'utf8');
    const match = source.match(/function pollDelay\(chatOpen, idle, random\) \{[\s\S]*?\n    \}/);
    return vm.runInNewContext(`(${match[0].replace('function pollDelay', 'function')})`);
}

// Simple seeded random so the same numbers come out every run.
function seeded(seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }

export function simulate({ widgets = 150, seconds = 600, mix = { active: 0.1, waiting: 0.3, quiet: 0.6 }, seed = 7 } = {}) {
    const pollDelay = loadPollDelay();
    const random = seeded(seed);
    const perSecond = new Array(seconds).fill(0);
    let time = 0; let sessionLookups = 0; let polls = 0;
    const clock = () => time * 1000;
    const cache = createSessionCache({ ttlMs: 45000, now: clock });
    for (let i = 0; i < widgets; i++) {
        const share = i / widgets;
        const kind = share < mix.active ? 'active' : share < mix.active + mix.waiting ? 'waiting' : 'quiet';
        // `idle` stays low while a person is active, sits in the 4..11 band while waiting, and is high when quiet.
        const idle = kind === 'active' ? 1 : kind === 'waiting' ? 6 : 20;
        const chatOpen = kind !== 'quiet';
        const token = `student-${i}`;
        let at = random() * 10; // panels were not all opened in the same second
        while (at < seconds) {
            time = at; polls++;
            if (cache.get(token, 'student') === undefined) { sessionLookups++; cache.set(token, 'student', `u${i}`); }
            perSecond[Math.floor(at)]++;
            at += pollDelay(chatOpen, idle, random()) / 1000;
        }
    }
    const peak = Math.max(...perSecond);
    return { widgets, seconds, polls, meanPerSecond: polls / seconds, peakPerSecond: peak, sessionLookups, sessionLookupsPerSecond: sessionLookups / seconds };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const widgets = Number(process.argv[2]) || 150; const seconds = Number(process.argv[3]) || 600;
    const typical = simulate({ widgets, seconds });
    const worst = simulate({ widgets, seconds, mix: { active: 1, waiting: 0, quiet: 0 } });
    const fmt = r => `polls ${r.polls}, mean ${r.meanPerSecond.toFixed(1)} req/s, busiest second ${r.peakPerSecond} req/s, Postgres session lookups ${r.sessionLookups} (${r.sessionLookupsPerSecond.toFixed(2)}/s)`;
    console.log(`Typical mix (10 % active, 30 % waiting, 60 % quiet), ${widgets} widgets, ${seconds} s:\n  ${fmt(typical)}`);
    console.log(`Worst case (everyone active at once):\n  ${fmt(worst)}`);
    console.log(typical.meanPerSecond <= 15 ? 'PASS: mean is within the 15 req/s line.' : 'FAIL: mean is above 15 req/s.');
}
