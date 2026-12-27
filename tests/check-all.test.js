// Tests for: the one-command check (IMP-05, part).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runSteps, STEPS } from '../scripts/check-all.js';

test('package.json has an "check" script that runs scripts/check-all.js', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(pkg.scripts.check, 'node scripts/check-all.js');
});

test('the steps are brand lint, contrast checker, then tests; only the tests are slow', () => {
    assert.deepEqual(STEPS.map(step => step.quick), [true, true, false]);
    assert.match(STEPS[0].args[0], /check-brand\.js$/);
    assert.match(STEPS[1].args[0], /check-theme-contrast\.js$/);
    assert.equal(STEPS[2].args[0], '--test');
    assert.ok(STEPS[2].args.includes('tests/check-all.test.js') && STEPS[2].args.every((arg, i) => i === 0 || (i === 1 && arg === '--test-reporter=tap') || /^tests\/[^/]+\.test\.js$/.test(arg)));
});

test('all passing: one PASS line per step and an all-passed summary', () => {
    const lines = [];
    const { failed } = runSteps([{ name: 'A' }, { name: 'B' }], () => ({ status: 0, output: 'noise' }), line => lines.push(line));
    assert.equal(failed, 0);
    assert.equal(lines.filter(line => line.startsWith('PASS')).length, 2);
    assert.ok(lines.some(line => /All 2 steps passed/.test(line)));
    assert.ok(!lines.some(line => line.includes('noise')), 'passing steps print no output');
});

test('a failing step prints the end of its output and the others still run', () => {
    const lines = [];
    const outputs = { A: { status: 0, output: '' }, B: { status: 1, output: 'line1\nthe reason' }, C: { status: 0, output: '' } };
    const { failed, results } = runSteps([{ name: 'A' }, { name: 'B' }, { name: 'C' }], step => outputs[step.name], line => lines.push(line));
    assert.equal(failed, 1);
    assert.equal(results.length, 3);
    assert.ok(lines.some(line => line.startsWith('FAIL  B')));
    assert.ok(lines.some(line => line.includes('the reason')));
    assert.ok(lines.some(line => /1 of 3 steps failed/.test(line)));
});
