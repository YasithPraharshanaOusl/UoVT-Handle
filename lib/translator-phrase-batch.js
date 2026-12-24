import { phraseId } from './phrase-library.js';

const columns = ['phrase_id', 'language', 'source', 'translation', 'work_id', 'revision'];
const spreadsheetFormula = /^(?:\s*[=+@-]|['\t\r\n])/;
const encodeCell = value => {
    const text = String(value ?? '');
    return '"' + (spreadsheetFormula.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
};

export function phraseCsv(rows) {
    return '\ufeff' + [columns.join(','), ...rows.map(row => row.map(encodeCell).join(','))].join('\r\n') + '\r\n';
}

export function parsePhraseCsv(value, language) {
    if (typeof value !== 'string' || !value.trim() || value.length > 9000) throw new TypeError('Choose a CSV file of up to 9,000 characters.');
    const input = value.replace(/^\ufeff/, '');
    const records = [];
    let record = [], cell = '', quoted = false, closed = false;
    function finishCell() {
        record.push(cell.startsWith("'") && spreadsheetFormula.test(cell.slice(1)) ? cell.slice(1) : cell);
        cell = ''; closed = false;
    }
    function finishRecord() {
        finishCell();
        if (record.some(Boolean)) records.push(record);
        record = [];
    }
    for (let index = 0; index < input.length; index++) {
        const character = input[index];
        if (quoted) {
            if (character !== '"') cell += character;
            else if (input[index + 1] === '"') { cell += '"'; index++; }
            else { quoted = false; closed = true; }
        } else if (character === ',') finishCell();
        else if (character === '\n' || character === '\r') {
            finishRecord();
            if (character === '\r' && input[index + 1] === '\n') index++;
        } else if (closed || (character === '"' && cell)) throw new TypeError('The CSV contains an invalid quoted field.');
        else if (character === '"') quoted = true;
        else cell += character;
    }
    if (quoted) throw new TypeError('Close every quoted CSV field.');
    finishRecord();
    const header = records.shift();
    if (header?.join(',') !== columns.join(',') || !records.length || records.length > 100) {
        throw new TypeError('Use the exported CSV headings and include 1–100 phrases.');
    }
    const seen = new Set();
    return records.map(row => {
        const [id, code, source, translation, workId, revision] = row;
        const phrase = phraseId(id);
        if (row.length !== columns.length || !phrase || code !== language || seen.has(phrase)
            || (workId && !phraseId(workId)) || !/^\d{1,10}$/.test(revision) || translation.length > 4000) {
            throw new TypeError('Each phrase must appear once with the selected language and its exported IDs and revision.');
        }
        seen.add(phrase);
        return { phraseId: phrase, expectedSource: source, translation, workId, expectedRevision: Number(revision) };
    }).filter(row => row.translation.trim());
}

export function similarNumberedPhrases(items, selected) {
    const source = selected?.source_text;
    const numbers = source?.match(/\b\d+\b/g);
    if (numbers?.length !== 1) return [];
    const shape = source.replace(/\b\d+\b/, '\u0000');
    return items.filter(item => item !== selected && item.source_text.replace(/\b\d+\b/, '\u0000') === shape)
        .map(item => ({ id: Number(item.id), source: item.source_text, number: item.source_text.match(/\b\d+\b/)[0], original: numbers[0] }));
}
