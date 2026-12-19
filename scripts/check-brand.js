// Brand lint. The product is ULLMS (University Learning Links Management Space).
//   1. Spelling: written ULLMS (all capitals). An all-lowercase "ullms" is allowed because it is part of web addresses and names in code
//      (ullms-theme, ullmsTheme, ullms_support). Any other capital-letter pattern of the word on its own is reported.
//   2. The old name must not come back: any "uovt" (in any letter case) is reported, except
//        - the authorship / non-affiliation sentences listed in ALLOWED below (a UoVT student built this project; that stays), and
//        - the few old names that old databases still hold (LEGACY), in the files named there.
// Run:  node scripts/check-brand.js     (npm run check and tests/brand-spelling-and-theme-docs.test.js run the same check)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FOLDERS = ['pages', 'component', 'lib', 'public', 'api', 'scripts', 'database', 'supabase', 'mongodb', 'docs'];
const FILES = ['server.js', 'README.md', 'ARCHITECTURE.md', 'CHANGES.md', 'ROADMAP_STATUS.md', 'package.json'];
const TEXT = /\.(js|jsx|css|html|md|json|txt|webmanifest|sql)$/;
const WORD = /(?<![A-Za-z])[Uu][Ll][Ll][Mm][Ss](?![A-Za-z])/g;
const OLD_BRAND = /uovt|vocational technology/gi;

// Who built the project and what it is not: these sentences name the university on purpose.
const ALLOWED = [
    'Built by a UoVT student, for fellow students',
    'UoVT සිසුවෙකු විසින්, සෙසු සිසුන් වෙනුවෙන්',
    'Made by a UoVT student, for fellow students.',
    'created and is maintained independently by a UoVT student',
    'It is not operated, approved, or officially affiliated with the University of Vocational Technology (UoVT).',
    'created by a UoVT student for the benefit of fellow students',
    'It is not an official University of Vocational Technology (UoVT) website or service.',
    'not an official website, service, or communication channel of the University of Vocational Technology (UoVT).',
    'why a UoVT student created this independent learning-resource hub',
    'independent UoVT student-created learning-resource website',
    'In his first year at UoVT,',
    'UoVT හි පළමු වසරේදී'
];
// Old names that an older database or a stored chat may still hold; the code has to recognise them once.
const LEGACY = {
    'supabase/schema.sql': ['is_uovt'],
    'database/install/postgres/002-schema.sql': ['is_uovt'],
    'lib/platform-schema.js': ['is_uovt'],
    'lib/representative-store.js': ["'UoVT Admin'"],
    // Historical programme-seed source is deliberately mapped to the legacy university data model.
    'lib/uovt-degree-seed-sql.js': ['UoVT', 'uovt', 'University of Vocational Technology', 'university of vocational technology', 'Vocational Technology', 'vocational technology'],
    'lib/uovt-degree-seed.js': ['UoVT', 'uovt', 'University of Vocational Technology', 'university of vocational technology', 'Vocational Technology', 'vocational technology'],
    // These two files are import utilities for historical BST resource datasets and must retain their source identifiers.
    'scripts/build-uovt-seed-sql.js': ['UoVT', 'uovt', 'Vocational Technology', 'vocational technology', 'University of Vocational Technology', 'university of vocational technology'],
    'supabase/uovt_bst_resources_import.sql': ['UoVT', 'uovt', 'Vocational Technology', 'vocational technology', 'University of Vocational Technology', 'university of vocational technology']
};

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
        ...FILES.map(name => path.join(root, name))].filter(file => { try { return statSync(file).isFile(); } catch { return false; } })
        .filter(file => path.relative(root, file).split(path.sep).join('/') !== 'scripts/check-brand.js'); // this file has to name the old brand to find it
    const problems = [];
    for (const file of files) {
        const relative = path.relative(root, file).split(path.sep).join('/');
        const allowed = [...ALLOWED, ...(LEGACY[relative] || [])];
        readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
            for (const match of line.matchAll(WORD)) {
                if (match[0] === 'ULLMS' || match[0] === 'ullms') continue;
                problems.push({ file: relative, line: index + 1, found: match[0], expected: 'ULLMS' });
            }
            let rest = line.toLowerCase();
            for (const text of allowed) rest = rest.split(text.toLowerCase()).join(' ');
            for (const match of rest.matchAll(OLD_BRAND)) problems.push({ file: relative, line: index + 1, found: match[0], expected: 'ULLMS (the old name is gone)' });
        });
    }
    return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const problems = findBrandProblems();
    for (const item of problems) console.error(`${item.file}:${item.line}  "${item.found}" should be ${item.expected}`);
    console.log(problems.length ? `${problems.length} brand problem(s).` : 'Brand is correct everywhere (ULLMS).');
    process.exit(problems.length ? 1 : 0);
}
