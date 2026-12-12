export function parseCsvTable(text) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let index = 0; index < text.length; index += 1) {
        const character = text[index];
        if (quoted) {
            if (character === '"' && text[index + 1] === '"') { cell += '"'; index += 1; }
            else if (character === '"') quoted = false;
            else cell += character;
        } else if (character === '"' && !cell) quoted = true;
        else if (character === ',') { row.push(cell); cell = ''; }
        else if (character === '\n' || character === '\r') {
            if (character === '\r' && text[index + 1] === '\n') index += 1;
            row.push(cell); cell = '';
            rows.push(row);
            row = [];
        } else cell += character;
    }
    if (quoted) return null;
    if (cell || row.length) {
        row.push(cell);
        rows.push(row);
    }
    return rows;
}

export function normalizeCsvHeader(value) {
    return String(value || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
}
