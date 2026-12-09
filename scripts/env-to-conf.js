// Turns an existing .env file into ullms.conf (the settings file), so nothing has to be typed again.
//   npm run conf:from-env                  reads ./.env, writes ./ullms.conf (refuses to replace an existing file)
//   npm run conf:from-env -- --force       replaces ullms.conf
//   npm run conf:from-env -- --in .env.production --out /etc/ullms/ullms.conf
// Old Supabase names become the neutral ones, the three settings the site never uses are left out, and the new file is private (chmod 600).
// It prints setting NAMES only, never a value. The pure part is envToConf(), which has tests.
import { existsSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import { CONF_KEYS } from '../lib/conf-file.js';

// Old name -> new name (the site reads both; the file is written with the new one).
const RENAMED = Object.freeze({
    SUPABASE_DB_CONNECTION_STRING: 'DATABASE_URL', SUPABASE_DB_URL: 'DATABASE_URL',
    SUPABASE_DB_CA_CERT: 'DB_CA_CERT', SUPABASE_DB_CA_CERT_FILE: 'DB_CA_CERT_FILE',
    SUPABASE_PLAN: 'DB_PLAN', SUPABASE_DB_LIMIT_MB: 'DB_LIMIT_MB'
});
// Settings the site never reads (kept out of the new file).
const UNUSED = new Set(['SUPABASE_URL', 'SUPABASE_HOST', 'SUPABASE_ANON_KEY']);

const SECTION_ORDER = ['database', 'support_chat', 'cache', 'admin', 'developer', 'mail', 'site'];
const SECTION_NOTES = {
    database: 'Where the students, resources and sessions are stored (PostgreSQL).',
    support_chat: 'Where the support chat is stored. Leave the store empty to follow the settings: MongoDB when its URL is set.',
    cache: 'Redis (optional).',
    admin: 'The /team/admin sign-in.', developer: 'The /team/develop sign-in.', mail: 'Outgoing e-mail.', site: 'Site address, contact and secrets.'
};

const sectionOf = Object.freeze(Object.fromEntries(Object.entries(CONF_KEYS).flatMap(([section, keys]) => Object.entries(keys).map(([key, name]) => [name, { section, key }]))));

/** One value as a conf line body: a long or awkward value goes between """ and """. */
export function confValue(value) {
    const text = String(value);
    if (/[\r\n]/.test(text) || /^["']/.test(text) || /["']$/.test(text) || text !== text.trim()) return `"""\n${text.replace(/\r\n/g, '\n').replace(/^\n+|\n+$/g, '')}\n"""`;
    return text;
}

/**
 * `env` = the parsed .env (name -> value). Returns { text, moved: [names written], renamed: [[old, new]], dropped: [names left out], notes: [strings] }.
 */
export function envToConf(env) {
    const values = {}; const renamed = []; const dropped = []; const notes = [];
    for (const [name, raw] of Object.entries(env)) {
        const value = String(raw ?? '').trim();
        if (UNUSED.has(name)) { dropped.push(name); continue; }
        if (value === '') continue;
        const target = RENAMED[name] || name;
        if (target !== name) renamed.push([name, target]);
        // A number alone as the plan (SUPABASE_PLAN=500) was meant as the size limit in MB.
        if (target === 'DB_PLAN' && /^\d+$/.test(value)) {
            values.DB_PLAN = 'custom'; values.DB_LIMIT_MB ??= value;
            notes.push(`${name} was "${value}": written as plan = custom with limit_mb = ${value}.`);
            continue;
        }
        // The neutral name already in the file wins over its older spelling.
        if (target in values && target !== name) continue;
        values[target] = value;
    }
    const bySection = new Map(); const other = [];
    for (const [name, value] of Object.entries(values)) {
        const place = sectionOf[name];
        if (!place) { other.push([name, value]); continue; }
        if (!bySection.has(place.section)) bySection.set(place.section, []);
        bySection.get(place.section).push([place.key, value]);
    }
    const out = ['# ullms.conf: where the site stores its data and how it signs people in. Keep this file private (chmod 600).',
        '# A line starting with # or ; is a comment. See ullms.conf.example for every setting.', ''];
    for (const section of SECTION_ORDER) {
        const rows = bySection.get(section);
        if (!rows) continue;
        out.push(`# ${SECTION_NOTES[section]}`, `[${section}]`);
        for (const [key, value] of rows) out.push(`${key} = ${confValue(value)}`);
        out.push('');
    }
    if (other.length) {
        out.push('# Other settings, written by their environment names.', '[other]');
        for (const [name, value] of other) out.push(`${name} = ${confValue(value)}`);
        out.push('');
    }
    const moved = [...bySection.values()].flat().length + other.length;
    return { text: out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n', moved, renamed, dropped, notes };
}

function readArgs(argv) {
    const args = { in: '.env', out: 'ullms.conf', force: false };
    for (let i = 0; i < argv.length; i += 1) {
        if (argv[i] === '--force') args.force = true;
        else if (argv[i] === '--in') args.in = argv[++i];
        else if (argv[i] === '--out') args.out = argv[++i];
        else { console.error(`Unknown option ${argv[i]}`); process.exit(2); }
    }
    return args;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
    const args = readArgs(process.argv.slice(2));
    const input = path.resolve(root, args.in); const output = path.resolve(root, args.out);
    if (!existsSync(input)) { console.error(`There is no ${args.in} file to read.`); process.exit(1); }
    if (existsSync(output) && !args.force) { console.error(`${args.out} already exists. Use --force to replace it.`); process.exit(1); }
    const result = envToConf(dotenv.parse(readFileSync(input)));
    writeFileSync(output, result.text, { mode: 0o600 });
    try { chmodSync(output, 0o600); } catch { /* not supported here (Windows) */ }
    console.log(`Wrote ${args.out}: ${result.moved} settings.`);
    for (const [from, to] of result.renamed) console.log(`  renamed ${from} -> ${to}`);
    if (result.dropped.length) console.log(`  left out (the site never uses them): ${result.dropped.join(', ')}`);
    for (const note of result.notes) console.log(`  note: ${note}`);
    console.log(`Next: start the site and check the [config] line in its log, then delete ${args.in} (and never commit ullms.conf).`);
}
