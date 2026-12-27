// One command for "is everything still fine?":  npm run check
// Runs the brand lint, the theme contrast checker and the whole test suite, one after the other, and prints ONE line
// per step. A failing step prints the end of its own output so you can see why. Exit code 0 only when all pass.
// Add --fast to skip the test suite (the two quick checks take about a second).
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Same files as `npm test` (tests/*.test.js), listed here because the child process has no shell to expand the pattern.
function testFiles() {
    return readdirSync(path.join(ROOT, 'tests')).filter(name => name.endsWith('.test.js')).sort().map(name => 'tests/' + name);
}

export const STEPS = [
    { name: 'Brand spelling (ULLMS)', cmd: process.execPath, args: ['scripts/check-brand.js'], quick: true },
    { name: 'Theme contrast', cmd: process.execPath, args: ['scripts/check-theme-contrast.js'], quick: true },
    { name: 'Tests', cmd: process.execPath, args: ['--test', '--test-reporter=tap', ...testFiles()], quick: false }
];

// `run(step)` returns { status, output }. Injected so a test can use fake steps.
export function failureExcerpt(name, output) {
    const text = String(output || '').trim();
    if (!text) return '(no output was produced)';
    const lines = text.split('\n');
    if (name === 'Tests') {
        const failures = [];
        for (let i = 0; i < lines.length; i++) {
            if (!/^not ok \d+\s+-/.test(lines[i])) continue;
            let start = i;
            while (start > 0 && !/^# Subtest:/.test(lines[start])) start--;
            let end = i + 1;
            while (end < lines.length && !/^# Subtest:|^1\.\.|^# tests |^# pass |^# fail /.test(lines[end])) end++;
            failures.push(lines.slice(start, Math.min(end, i + 45)).join('\n'));
            if (failures.length >= 30) break;
        }
        if (failures.length) {
            // A test worker can terminate before it emits its own TAP failure (for example, an uncaught
            // exception during module teardown). Keep the raw tail as well as parsed TAP blocks so CI
            // shows the worker's diagnostic instead of only "test failed".
            const tail = lines.slice(-180).join('\n');
            return (failures.join('\n\n') + '\n\n--- raw test-runner tail ---\n' + tail).slice(0, 48000);
        }
    }
    return lines.slice(-50).join('\n');
}

export function runSteps(steps, run, log = console.log) {
    const results = [];
    for (const step of steps) {
        const started = Date.now();
        const { status, output } = run(step);
        const seconds = ((Date.now() - started) / 1000).toFixed(1);
        const ok = status === 0;
        log(`${ok ? 'PASS' : 'FAIL'}  ${step.name}  (${seconds} s)`);
        if (!ok) log(failureExcerpt(step.name, output));
        results.push({ name: step.name, ok });
    }
    const failed = results.filter(item => !item.ok).length;
    log(failed ? `\n${failed} of ${results.length} steps failed.` : `\nAll ${results.length} steps passed.`);
    return { results, failed };
}

function realRun(step) {
    const done = spawnSync(step.cmd, step.args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    let output = `${done.stdout || ''}\n${done.stderr || ''}`;
    if ((done.status ?? 1) !== 0 && step.name === 'Tests') {
        // Re-run the flaky worker file alone with the spec reporter. The aggregate TAP reporter can
        // otherwise reduce an early worker exit to the unhelpful message "test failed".
        const diagnostic = spawnSync(process.execPath, ['--test', '--test-reporter=spec', 'tests/support-polish.test.js'], {
            cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024
        });
        output += `\n--- isolated support-polish diagnostics (spec reporter) ---\n${diagnostic.stdout || ''}\n${diagnostic.stderr || ''}`;
    }
    return { status: done.status ?? 1, output };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const fast = process.argv.includes('--fast');
    const { failed } = runSteps(fast ? STEPS.filter(step => step.quick) : STEPS, realRun);
    process.exit(failed ? 1 : 0);
}
