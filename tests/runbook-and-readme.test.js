// The runbook and README must stay true to the code they describe.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('the runbook lists every cron job of vercel.json and the secret they need', () => {
    const runbook = read('docs/RUNBOOK.md');
    const vercel = JSON.parse(read('vercel.json'));
    for (const cron of vercel.crons) assert.ok(runbook.includes(cron.path), `${cron.path} missing`);
    assert.ok(runbook.includes('CRON_SECRET'));
});

test('the runbook lists the backed-up tables and says healthz does not test a database', () => {
    const runbook = read('docs/RUNBOOK.md');
    const policy = read('lib/backup-policy.js');
    for (const table of policy.match(/portal_[a-z_]+/g)) assert.ok(runbook.includes(table), `${table} missing`);
    assert.match(runbook, /does not test any database/);
});

test('the README has the story, the brand rule and links to the documents that exist', () => {
    const readme = read('README.md');
    assert.match(readme, /\*\*ULLMS\*\*/);
    // links to dot-files (the .env.example sample) are not checked: that sample is not shipped in the zip
    for (const link of readme.match(/\]\(\.\/[^.][^)]*\)/g)) {
        const file = link.slice(3, -1);
        assert.ok(fs.existsSync(path.join(root, file)), `${file} does not exist`);
    }
});

test('the runbook and README carry no version label and no wrong brand spelling', () => {
    for (const f of ['docs/RUNBOOK.md', 'README.md']) {
        const text = read(f);
        assert.ok(!/Version \d+/.test(text), f);
        assert.ok(!/Ullms|ULLms|UlLMS|ULLMs/.test(text), f);
    }
});
