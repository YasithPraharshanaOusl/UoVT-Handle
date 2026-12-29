// Lists visible English text in student/public templates that is not a built-in phrase: node scripts/scan-phrases.js > missing.csv
// It reads source files only. Phrases added in the database are not seen, and text built by scripts can be missed.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as phrases from '../lib/site-phrases.js';
import { isNonTranslatableSource } from '../lib/translation-source.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Screens and fragments that are never translated; add a path here to leave it out.
const EXCLUDE = [];
const CODE = /=>|\);|\.replace\(|\|\||===|^['"`)\]}]/; // program text picked up by mistake
const STAFF = /(^|\/)(admin|developer|css)(\/|$)|^pages\/team\/(?!representative)/; // staff pages stay in English
const normalize = value => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

export function extract(source) {
    const blank = match => match.replace(/[^\n]/g, ' '); // keeps line numbers
    const html = source.replace(/<(script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi, blank);
    const found = [];
    const pattern = /(?<=<(?:h[1-6]|p|a|button|label|option|span|li|th|td|strong|small|legend|summary)\b[^<>]*>)([^<>{}$`]+)(?=<)|\s(?:placeholder|title|aria-label|alt)="([^"<>{}$`]+)"/g;
    for (const match of html.matchAll(pattern)) {
        const text = (match[1] ?? match[2]).replace(/\s+/g, ' ').trim();
        if (CODE.test(text) || isNonTranslatableSource(text) || text === 'ULLMS' || /@|&\w+;|['"]\s*\+/.test(text)) continue;
        found.push({ text, line: html.slice(0, match.index).split('\n').length });
    }
    for (const match of html.matchAll(/\.(?:textContent|innerText|placeholder|title)\s*=\s*'([^'\\<>{}$]+)'/g)) {
        if (!isNonTranslatableSource(match[1])) found.push({ text: match[1].trim(), line: html.slice(0, match.index).split('\n').length });
    }
    return found;
}

function walk(dir) {
    return readdirSync(dir).flatMap(name => {
        const full = path.join(dir, name);
        const rel = path.relative(ROOT, full).split(path.sep).join('/');
        if (STAFF.test(rel) || EXCLUDE.includes(rel)) return [];
        if (statSync(full).isDirectory()) return walk(full);
        if (/(admin|developer|translator|translation|lecturer|moderator|management|team|staff|phrase)/.test(name)) return [];
        return /\.(jsx|js|html)$/.test(name) ? [full] : [];
    });
}

function registered() {
    const all = Object.values(phrases).flatMap(value => typeof value === 'function' ? value() : value);
    return new Set(all.filter(value => typeof value === 'string').map(normalize));
}

// Quoted, and a leading = + - @ is disarmed so a spreadsheet never runs it as a formula.
const cell = value => '"' + String(value).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""') + '"';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const known = registered();
    const missing = new Map();
    for (const file of ['pages', 'component', 'lib'].flatMap(dir => walk(path.join(ROOT, dir)))) {
        for (const { text, line } of extract(readFileSync(file, 'utf8'))) {
            if (known.has(normalize(text))) continue;
            const item = missing.get(normalize(text)) || { text, at: path.relative(ROOT, file) + ':' + line, count: 0 };
            item.count++;
            missing.set(normalize(text), item);
        }
    }
    if (process.argv.includes('--manifest')) {
        const lines = [...missing.values()].sort((a, b) => a.text < b.text ? -1 : 1).map(item => '    ' + JSON.stringify(item));
        writeFileSync(path.join(ROOT, 'lib/phrase-manifest.js'), '// Made by: node scripts/scan-phrases.js --manifest\nexport const PHRASE_MANIFEST = [\n' + lines.join(',\n') + '\n];\n');
    }
    console.log('phrase,first_seen,occurrences');
    for (const item of missing.values()) console.log([item.text, item.at, item.count].map(cell).join(','));
    console.error(`${missing.size} phrases not in the built-in list (${known.size} registered).`);
}
