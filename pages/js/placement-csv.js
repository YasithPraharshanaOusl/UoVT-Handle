// Parse the placement template locally. No file upload, partial apply or inference by degree name.
export function readPlacementCsv(text) {
    if (text.length > 100000) throw new Error('Use a CSV up to 100 KB.');
    const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    if (lines.shift()?.trim() !== 'departmentId,degreeCourseId,year,semester,subject,code')
        throw new Error('Keep the six template columns in their original order.');
    if (!lines.length || lines.length > 100) throw new Error('Provide 1 to 100 placement rows.');
    return lines.map((line, i) => {
        const fields = [];
        const cell = /(?:^|,)(?:"((?:[^"]|"")*)"|([^",]*))(?=,|$)/y;
        let pos = 0;
        while (fields.length < 6) {
            cell.lastIndex = pos;
            const match = cell.exec(line);
            if (!match || cell.lastIndex === pos) break;
            fields.push((match[1] ?? match[2]).replaceAll('""', '"').trim());
            pos = cell.lastIndex;
            if (pos === line.length) break;
        }
        const [dept, degree, year, semester, subject, code] = fields;
        if (pos !== line.length || fields.length !== 6 || !/^[1-9]\d*$/.test(dept)
            || (degree && !/^[1-9]\d*$/.test(degree)) || !/^[1-8]$/.test(year)
            || !/^([1-9]|1\d|2[0-4])$/.test(semester) || !subject || subject.length > 200 || code.length > 40)
            throw new Error(`Check row ${i + 2}. Use six columns and one line per placement.`);
        return { target: dept + ':' + degree, year, semester, subject, code };
    });
}
