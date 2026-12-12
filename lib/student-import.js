// Students > Import CSV: update the CURRENT SEMESTER of students that already exist (the term roll-over). It never creates an account and never
// touches a password, an e-mail, a department or a degree. A row names the student by username or index number; the export file works as is.
// Pure rules here (reading the file, planning the changes); the database part is lib/student-import-store.js.
import { readPeriod, periodShort, PERIOD_PRE, LAST_SEMESTER, semesterCode, semesterNumber } from './library-period.js';
import { termLabelOf, termWord } from './term-structure.js';

export const MAX_IMPORT_ROWS = 5000;
export const MAX_IMPORT_CHARS = 900000;

const KEY_NAMES = new Map([['username', 'username'], ['user', 'username'], ['index_number', 'index'], ['index', 'index'], ['index_no', 'index'], ['university_index_no', 'index']]);
// "semester" is the usual column name; the other names let a trimester / quarter / year file be used as it is.
const SEMESTER_NAMES = new Set(['semester', 'current_semester', 'sem', 'period', 'current_period', 'study_period', 'term', 'trimester', 'quarter', 'year', 'level', 'session', 'block', 'module']);

/** CSV text into rows of cells: quotes, doubled quotes, commas and line breaks inside quotes, a BOM, \r\n. Blank lines are dropped. */
export function parseCsv(text) {
    const source = String(text ?? '').replace(/^﻿/, '');
    const rows = []; let row = []; let cell = ''; let quoted = false;
    const endCell = () => { row.push(cell); cell = ''; };
    const endRow = () => { endCell(); if (row.some(value => value.trim() !== '')) rows.push(row); row = []; };
    for (let i = 0; i < source.length; i += 1) {
        const char = source[i];
        if (quoted) {
            if (char === '"' && source[i + 1] === '"') { cell += '"'; i += 1; } else if (char === '"') quoted = false; else cell += char;
        } else if (char === '"' && cell === '') quoted = true;
        else if (char === ',') endCell();
        else if (char === '\n') endRow();
        else if (char === '\r') { if (source[i + 1] !== '\n') endRow(); } else cell += char;
    }
    if (cell !== '' || row.length > 0) endRow();
    return rows;
}

/** "3", "Sem 3", "Semester 3", "Pre-acd" -> 3 / 9. COM, 0, blank and anything else -> null (COM is never a student's semester). */
export function readStudentSemester(value) {
    const raw = String(value ?? '').trim().toLowerCase();
    if (/^\d{1,2}$/.test(raw)) {
        const number = Number(raw);
        if (number === PERIOD_PRE) return PERIOD_PRE;
        return number >= 1 && number <= LAST_SEMESTER ? semesterCode(number) : null;
    }
    return readPeriod(raw, { common: false });
}

const headerName = value => String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');

/**
 * Read the whole file. Returns { rows: [{ line, username, index, semester }], problems: [{ line, message }], error }.
 * `line` is the line number in the file (the header is line 1). A row with an empty semester cell is skipped without a problem.
 */
export function readStudentImport(text) {
    if (typeof text !== 'string' || text.trim() === '') return { rows: [], problems: [], error: 'Choose a CSV file or paste its text.' };
    if (text.length > MAX_IMPORT_CHARS) return { rows: [], problems: [], error: 'That file is too large. Split it into smaller files.' };
    const table = parseCsv(text);
    const header = (table.shift() || []).map(headerName);
    const keys = { username: header.findIndex(name => KEY_NAMES.get(name) === 'username'), index: header.findIndex(name => KEY_NAMES.get(name) === 'index') };
    const semester = header.findIndex(name => SEMESTER_NAMES.has(name));
    if (keys.username < 0 && keys.index < 0) return { rows: [], problems: [], error: 'The first line must have a "username" or an "index_number" column.' };
    if (semester < 0) return { rows: [], problems: [], error: 'The first line must have a "semester" column (a "period" or "term" column works too).' };
    if (table.length === 0) return { rows: [], problems: [], error: 'The file has no student rows.' };
    if (table.length > MAX_IMPORT_ROWS) return { rows: [], problems: [], error: `At most ${MAX_IMPORT_ROWS} students at a time (this file has ${table.length}).` };
    const rows = []; const problems = [];
    table.forEach((cells, offset) => {
        const line = offset + 2;
        const username = keys.username >= 0 ? String(cells[keys.username] ?? '').trim().toLowerCase() : '';
        const index = keys.index >= 0 ? String(cells[keys.index] ?? '').trim() : '';
        const raw = String(cells[semester] ?? '').trim();
        if (raw === '') return;
        if (!username && !index) { problems.push({ line, message: 'No username or index number.' }); return; }
        const value = readStudentSemester(raw);
        if (value === null) { problems.push({ line, message: `"${raw.slice(0, 20)}" is not a study period (use 1 to ${LAST_SEMESTER}, or Pre-acd).` }); return; }
        rows.push({ line, username, index, semester: value });
    });
    return { rows, problems, error: '' };
}

/**
 * What the file would do, given the students found in the database.
 * `found` = { byUsername: Map(lower username -> student), byIndex: Map(lower index -> [students]) }; a student = { username, current_semester, max_semester }.
 * Returns { changes: [{ line, username, from, to }], same: n, problems: [{ line, message }] }.
 */
export function planStudentImport(rows, found) {
    const changes = []; const problems = []; const seen = new Map(); let same = 0;
    for (const row of rows) {
        let student = null;
        if (row.username) student = found.byUsername.get(row.username) || null;
        else {
            const matches = found.byIndex.get(row.index.toLowerCase()) || [];
            if (matches.length > 1) { problems.push({ line: row.line, message: `Index number ${row.index} belongs to ${matches.length} students. Use the username.` }); continue; }
            student = matches[0] || null;
        }
        if (!student) { problems.push({ line: row.line, message: `No student found for ${row.username || row.index}.` }); continue; }
        const academicSemester = semesterNumber(row.semester);
        if (row.semester !== PERIOD_PRE && academicSemester > (Number(student.max_semester) || LAST_SEMESTER)) {
            problems.push({ line: row.line, message: `${student.username}: ${termWord(termLabelOf(student.term_label))} ${academicSemester} is more than their degree has (${student.max_semester}).` });
            continue;
        }
        if (seen.has(student.username)) { problems.push({ line: row.line, message: `${student.username} is already on line ${seen.get(student.username)}.` }); continue; }
        seen.set(student.username, row.line);
        if (Number(student.current_semester) === row.semester) { same += 1; continue; }
        changes.push({ line: row.line, username: student.username, from: periodShort(student.current_semester, termLabelOf(student.term_label)), to: periodShort(row.semester, termLabelOf(student.term_label)), semester: row.semester });
    }
    return { changes, same, problems };
}

export function importDetail(applied, fileRows) {
    return `${applied} student${applied === 1 ? '' : 's'} moved to a new study period from a CSV file (${fileRows} row${fileRows === 1 ? '' : 's'} in the file).`;
}
