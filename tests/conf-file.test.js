// The settings file ullms.conf (lib/conf-file.js) and the helper that turns an old .env into it (scripts/env-to-conf.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, chmodSync, statSync, rmSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { parseConf, applyConf, findConfFile, loadConfFile, CONF_KEYS } from '../lib/conf-file.js';
import { loadEnvFiles } from '../lib/load-env.js';
import { REQUIRED_ENV, OPTIONAL_ENV } from '../lib/config.js';
import { envToConf } from '../scripts/env-to-conf.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const temp = () => mkdtempSync(path.join(os.tmpdir(), 'ullms-conf-'));
const quiet = { warn() {}, log() {}, error() {} };

test('sections and friendly names become the environment names the code reads', () => {
    const { values, problems } = parseConf(`
# a comment
; another comment
[database]
engine = postgres
host = 127.0.0.1
port=5433
name = ullms
password = pa#ss;word=1
[support_chat]
store = database
[admin]
username = "boss"
password = 'x y z'
`);
    assert.deepEqual(problems, []);
    assert.deepEqual(values, {
        DB_ENGINE: 'postgres', DB_HOST: '127.0.0.1', DB_PORT: '5433', DB_NAME: 'ullms', DB_PASSWORD: 'pa#ss;word=1',
        SUPPORT_CHAT_DB: 'database', ADMIN_USERNAME: 'boss', ADMIN_PASSWORD: 'x y z'
    });
});

test('an environment name works in any section, a later line wins, an empty value clears a setting', () => {
    const { values, problems } = parseConf('[site]\nSMTP_HOST = smtp.example.com\n[database]\nurl = a\nurl = b\nname = x\nname =\nCUSTOM_FLAG=1');
    assert.deepEqual(problems, []);
    assert.deepEqual(values, { SMTP_HOST: 'smtp.example.com', DATABASE_URL: 'b', CUSTOM_FLAG: '1' });
});

test('a value over several lines (a certificate) sits between triple quotes', () => {
    const pem = '-----BEGIN CERTIFICATE-----\nMIIabc\ndef==\n-----END CERTIFICATE-----';
    const { values, problems } = parseConf(`[database]\nca_cert = """\n${pem}\n"""\nplan = custom`);
    assert.deepEqual(problems, []);
    assert.equal(values.DB_CA_CERT, pem);
    assert.equal(values.DB_PLAN, 'custom');
    assert.equal(parseConf('[database]\nca_cert = """one line"""').values.DB_CA_CERT, 'one line');
});

test('mistakes are reported with their line number and never stop the rest of the file', () => {
    const { values, problems } = parseConf('stray = 1\n[database]\nnonsense line\nbogus_key = 1\nhost = h\n[database]\nca_cert = """\nnever closed');
    assert.equal(values.DB_HOST, 'h');
    assert.deepEqual(problems.map(item => item.line), [1, 3, 4, 7]);
    assert.match(problems[0].message, /outside a \[section\]/);
    assert.match(problems[2].message, /Unknown setting "database\.bogus_key"/);
    assert.match(problems[3].message, /never closed/);
    assert.deepEqual(parseConf('').values, {});
    assert.deepEqual(parseConf(null).problems, []);
});

test('a name that is already set is never replaced', () => {
    const env = { DATABASE_URL: 'from-the-host' };
    assert.deepEqual(applyConf({ DATABASE_URL: 'from-conf', DB_NAME: 'x' }, env), ['DB_NAME']);
    assert.deepEqual(env, { DATABASE_URL: 'from-the-host', DB_NAME: 'x' });
});

test('the file is found in this order: ULLMS_CONF, next to server.js, /etc/ullms', () => {
    const dir = temp(); const other = temp();
    try {
        assert.notEqual(findConfFile(dir, {}), path.join(dir, 'ullms.conf')); // nothing there (an /etc file, if any, is not ours)
        writeFileSync(path.join(dir, 'ullms.conf'), '[database]\nname = a');
        assert.equal(findConfFile(dir, {}), path.join(dir, 'ullms.conf'));
        writeFileSync(path.join(other, 'my.conf'), '[database]\nname = b');
        assert.equal(findConfFile(dir, { ULLMS_CONF: path.join(other, 'my.conf') }), path.join(other, 'my.conf'));
        assert.equal(findConfFile(dir, { ULLMS_CONF: path.join(other, 'missing.conf') }), path.join(dir, 'ullms.conf'));
    } finally { rmSync(dir, { recursive: true, force: true }); rmSync(other, { recursive: true, force: true }); }
});

test('loading reports names and line numbers only (never a value) and warns about a file everybody can read', { skip: process.platform === 'win32' }, () => {
    const dir = temp();
    const file = path.join(dir, 'ullms.conf');
    try {
        writeFileSync(file, '[database]\npassword = super-secret-value\nbogus = super-secret-too\n', { mode: 0o644 });
        chmodSync(file, 0o644);
        const messages = []; const env = {};
        const result = loadConfFile({ root: dir, env, log: { warn: message => messages.push(message) } });
        assert.equal(result.file, file);
        assert.deepEqual(result.applied, ['DB_PASSWORD']);
        assert.equal(result.loose, true);
        assert.equal(env.DB_PASSWORD, 'super-secret-value');
        assert.ok(messages.some(message => /chmod 600/.test(message)));
        assert.ok(messages.some(message => /line 3/.test(message)));
        assert.ok(!messages.join('\n').includes('super-secret'));
        chmodSync(file, 0o600);
        assert.equal(loadConfFile({ root: dir, env: {}, log: quiet }).loose, false);
        assert.deepEqual(loadConfFile({ root: temp(), env: { ULLMS_CONF: '' }, log: quiet }).applied.length >= 0, true);
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('order of strength: real environment > ullms.conf > .env.local > .env', () => {
    const dir = temp();
    const names = ['ZZ_ULLMS_A', 'ZZ_ULLMS_B', 'ZZ_ULLMS_C', 'ZZ_ULLMS_D'];
    const saved = names.map(name => [name, process.env[name]]);
    const savedConf = process.env.ULLMS_CONF; process.env.ULLMS_CONF = path.join(dir, 'ullms.conf');
    try {
        writeFileSync(path.join(dir, 'ullms.conf'), '[other]\nZZ_ULLMS_A = conf\nZZ_ULLMS_B = conf\nZZ_ULLMS_C = conf');
        writeFileSync(path.join(dir, '.env.local'), 'ZZ_ULLMS_B=local\nZZ_ULLMS_C=local\nZZ_ULLMS_D=local');
        writeFileSync(path.join(dir, '.env'), 'ZZ_ULLMS_C=env\nZZ_ULLMS_D=env\nZZ_ULLMS_E=env');
        for (const name of [...names, 'ZZ_ULLMS_E']) delete process.env[name];
        process.env.ZZ_ULLMS_A = 'real';
        const result = loadEnvFiles(dir, { log: quiet });
        assert.equal(result.file, path.join(dir, 'ullms.conf'));
        assert.deepEqual(['ZZ_ULLMS_A', 'ZZ_ULLMS_B', 'ZZ_ULLMS_C', 'ZZ_ULLMS_D', 'ZZ_ULLMS_E'].map(name => process.env[name]), ['real', 'conf', 'conf', 'local', 'env']);
    } finally {
        for (const name of [...names, 'ZZ_ULLMS_E']) delete process.env[name];
        for (const [name, value] of saved) if (value !== undefined) process.env[name] = value;
        if (savedConf === undefined) delete process.env.ULLMS_CONF; else process.env.ULLMS_CONF = savedConf;
        rmSync(dir, { recursive: true, force: true });
    }
});

test('every friendly name points at a setting the site really has', () => {
    const known = new Set([...REQUIRED_ENV, ...OPTIONAL_ENV].map(([name]) => name));
    const example = read('.env.example');
    const missing = [];
    for (const [section, keys] of Object.entries(CONF_KEYS)) {
        for (const [key, name] of Object.entries(keys)) if (!known.has(name) && !new RegExp(`^#?\\s*${name}=`, 'm').test(example)) missing.push(`${section}.${key} -> ${name}`);
    }
    assert.deepEqual(missing, []);
});

test('ullms.conf.example parses without a problem, uses only real settings and is not ignored by the zip rules', () => {
    const { values, problems } = parseConf(read('ullms.conf.example'));
    assert.deepEqual(problems, []);
    assert.deepEqual(values, { DB_ENGINE: 'mysql' }); // everything else is a comment until the owner removes the #
    // every commented "name = value" line of the example is a real key
    const names = [];
    let section = '';
    for (const line of read('ullms.conf.example').split('\n')) {
        const header = /^\[([a-z_]+)\]$/.exec(line.trim());
        if (header) { section = header[1]; continue; }
        const commented = /^#\s*([a-z_]+)\s*=/.exec(line);
        if (commented && section && !(commented[1] in (CONF_KEYS[section] || {}))) names.push(`${section}.${commented[1]}`);
    }
    assert.deepEqual(names, []);
    const ignore = read('.gitignore');
    assert.match(ignore, /^ullms\.conf$/m);
    assert.doesNotMatch(ignore, /ullms\.conf\.example/);
});

test('the server and the scripts load the settings through lib/load-env.js', () => {
    assert.match(read('server.js'), /loadEnvFiles\(__dirname\)/);
    for (const file of ['scripts/setup-database.js', 'scripts/reset-staff-credentials.js', 'mongodb/support-chat-schema.js']) assert.match(read(file), /loadEnvFiles/, file);
    assert.doesNotMatch(read('server.js'), /dotenv\.config/);
});

// ---- .env -> ullms.conf ---------------------------------------------------------------------------------------------------
const PEM = '-----BEGIN CERTIFICATE-----\nMIIfake1\nMIIfake2==\n-----END CERTIFICATE-----';
// shaped like a real hand-written .env: spaces around =, quotes, a multi-line certificate, old names, a plan written as a number
const SAMPLE_ENV = `UPSTASH_REDIS_REST_URL="https://example.upstash.io"
UPSTASH_REDIS_REST_TOKEN="token-1"
MONGODB_CONNECTION_STRING="mongodb://user:pw@host-a:27017,host-b:27017/?ssl=true"
SUPABASE_URL="https://abc.supabase.co"
SUPABASE_HOST = "aws-0.pooler.example.com"
SUPABASE_ANON_KEY="anon-key-1"
SUPABASE_DB_CONNECTION_STRING ="postgresql://u:p@aws-0.pooler.example.com:6543/postgres"
SUPABASE_DB_CA_CERT = "${PEM}"
SUPABASE_PLAN = "500"
ADMIN_USERNAME="admin"
ADMIN_PASSWORD="long-enough-1"
DEV_USERNAME="dev"
DEV_PASSWORD="dev-password-1"
DEV_VERIFY_TOKEN = "123456"
SMTP_HOST=smtp.example.com
SOME_OTHER_FLAG=yes
`;

test('.env becomes ullms.conf: old names renamed, unused ones left out, a numeric plan means a custom limit', () => {
    const result = envToConf(dotenv.parse(SAMPLE_ENV));
    assert.deepEqual(result.dropped.sort(), ['SUPABASE_ANON_KEY', 'SUPABASE_HOST', 'SUPABASE_URL']);
    assert.deepEqual(result.renamed.map(pair => pair.join('>')).sort(), ['SUPABASE_DB_CA_CERT>DB_CA_CERT', 'SUPABASE_DB_CONNECTION_STRING>DATABASE_URL', 'SUPABASE_PLAN>DB_PLAN']);
    assert.match(result.notes[0], /custom/);
    assert.doesNotMatch(result.text, /SUPABASE_|anon-key-1|abc\.supabase\.co/);
    const { values, problems } = parseConf(result.text);
    assert.deepEqual(problems, []);
    assert.deepEqual(values, {
        DATABASE_URL: 'postgresql://u:p@aws-0.pooler.example.com:6543/postgres',
        DB_CA_CERT: PEM, DB_PLAN: 'custom', DB_LIMIT_MB: '500',
        MONGODB_CONNECTION_STRING: 'mongodb://user:pw@host-a:27017,host-b:27017/?ssl=true',
        UPSTASH_REDIS_REST_URL: 'https://example.upstash.io', UPSTASH_REDIS_REST_TOKEN: 'token-1',
        ADMIN_USERNAME: 'admin', ADMIN_PASSWORD: 'long-enough-1',
        DEV_USERNAME: 'dev', DEV_PASSWORD: 'dev-password-1', DEV_VERIFY_TOKEN: '123456',
        SMTP_HOST: 'smtp.example.com', SOME_OTHER_FLAG: 'yes'
    });
    // the readable sections come first, in a fixed order
    assert.ok(result.text.indexOf('[database]') < result.text.indexOf('[support_chat]'));
    assert.ok(result.text.indexOf('[support_chat]') < result.text.indexOf('[cache]'));
    assert.ok(result.text.indexOf('[admin]') < result.text.indexOf('[other]'));
});

test('a plan that is a word stays a word; the neutral name already in the file beats its older spelling', () => {
    assert.deepEqual(parseConf(envToConf({ SUPABASE_PLAN: 'pro' }).text).values, { DB_PLAN: 'pro' });
    assert.deepEqual(parseConf(envToConf({ SUPABASE_DB_CONNECTION_STRING: 'old', DATABASE_URL: 'new' }).text).values, { DATABASE_URL: 'new' });
    assert.deepEqual(parseConf(envToConf({ DB_PASSWORD: '  spaced "quoted"  ' }).text).values, { DB_PASSWORD: 'spaced "quoted"' });
    assert.equal(envToConf({ ADMIN_USERNAME: '' }).moved, 0);
});

test('npm run conf:from-env writes a private file, prints names only and will not replace a file without --force', { skip: process.platform === 'win32' }, () => {
    const dir = temp();
    try {
        const input = path.join(dir, '.env'); const output = path.join(dir, 'ullms.conf');
        writeFileSync(input, SAMPLE_ENV);
        const script = path.join(root, 'scripts', 'env-to-conf.js');
        const out = execFileSync(process.execPath, [script, '--in', input, '--out', output], { encoding: 'utf8' });
        assert.match(out, /Wrote .*: \d+ settings/);
        assert.match(out, /renamed SUPABASE_DB_CONNECTION_STRING -> DATABASE_URL/);
        assert.match(out, /left out .*SUPABASE_ANON_KEY/);
        for (const secret of ['token-1', 'long-enough-1', 'dev-password-1', 'MIIfake1', 'user:pw@']) assert.ok(!out.includes(secret), 'the output must not show a value');
        assert.equal(statSync(output).mode & 0o777, 0o600);
        assert.deepEqual(parseConf(readFileSync(output, 'utf8')).problems, []);
        assert.throws(() => execFileSync(process.execPath, [script, '--in', input, '--out', output], { encoding: 'utf8', stdio: 'pipe' }), /already exists/);
        execFileSync(process.execPath, [script, '--in', input, '--out', output, '--force'], { encoding: 'utf8' });
        mkdirSync(path.join(dir, 'empty'));
        assert.throws(() => execFileSync(process.execPath, [script, '--in', path.join(dir, 'nope'), '--out', path.join(dir, 'x.conf')], { encoding: 'utf8', stdio: 'pipe' }), /no .* file to read/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
