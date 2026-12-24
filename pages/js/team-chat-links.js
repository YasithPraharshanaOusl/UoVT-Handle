// Shared by the server-rendered message and the browser renderer. Text stays text;
// only explicitly typed HTTP(S) URLs become links. No link-preview requests.
export function messageParts(value) {
    const text = String(value ?? '');
    const parts = [];
    let offset = 0;
    for (const match of text.matchAll(/https?:\/\/[^\s<>"'\u0000-\u001f]+/gi)) {
        let raw = match[0].replace(/[.,!?;:]+$/, '');
        while (raw.endsWith(')') && (raw.match(/\)/g)||[]).length > (raw.match(/\(/g)||[]).length) raw = raw.slice(0,-1);
        if (!raw) continue;
        try {
            const url = new URL(raw);
            if (!['http:','https:'].includes(url.protocol) || !url.hostname || url.username || url.password) continue;
            if (match.index > offset) parts.push({text:text.slice(offset,match.index)});
            parts.push({text:raw,href:url.href});
            offset = match.index + raw.length;
        } catch { /* malformed URLs remain plain text */ }
    }
    if (offset < text.length) parts.push({text:text.slice(offset)});
    return parts;
}
