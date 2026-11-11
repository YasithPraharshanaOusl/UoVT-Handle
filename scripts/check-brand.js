// Brand spelling lint: the name is written UoVT (capital U, lowercase o, capital V, capital T).
// Fails on any other capital-letter pattern of the word on its own (all capitals, only the first letter, and so on). An all-lowercase "uovt" is allowed because it
// is part of web addresses and names in code (uovt_support, uovtTheme, uovt.ypcs.com.lk).
// Run:  node scripts/check-brand.js     (npm test runs the same check through tests/brand-spelling.test.js)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FOLDERS = ['pages', 'component', 'lib', 'public', 'api', 'scripts', 'supabase', 'mongodb', 'docs'];
const FILES = ['server.js', 'README.md', 'ARCHITECTURE.md', 'CHANGES.md', 'ROADMAP_STATUS.md', 'package.json'];
const TEXT = /\.(js|jsx|css|html|md|json|txt|webmanifest|sql)$/;
// A "word" here is letters only, so uovtTheme or is_uovt are other words and are not judged.
const WORD = /(?<![A-Za-z])[Uu][Oo][Vv][Tt](?![A-Za-z])/g;

function walk(dir, out = []) {
    for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name.startsWith('.')) continue;
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full, out); else if (TEXT.test(name)) out.push(full);
    }
    return out;
}

export function findBrandProblems(root = ROOT) {
    const files = [...FOLDERS.flatMap(folder => { try { return walk(path.join(root, folder)); } catch { return []; } }),
        ...FILES.map(name => path.join(root, name))].filter(file => { try { return statSync(file).isFile(); } catch { return false; } });
    const problems = [];
    for (const file of files) {
        const lines = readFileSync(file, 'utf8').split('\n');
        lines.forEach((line, index) => {
            for (const match of line.matchAll(WORD)) {
                const word = match[0];
                if (word === 'UoVT' || word === 'uovt') continue;
                problems.push({ file: path.relative(root, file), line: index + 1, found: word });
            }
        });
    }
    return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const problems = findBrandProblems();
    for (const item of problems) console.error(`${item.file}:${item.line}  "${item.found}" should be "UoVT"`);
    console.log(problems.length ? `${problems.length} wrong spelling(s).` : 'Brand spelling is correct everywhere.');
    process.exit(problems.length ? 1 : 0);
}
