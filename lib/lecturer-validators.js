// Small, deterministic validators shared by the Lecturer Link Set form and tests.
const clean = (value, max) => (typeof value === 'string' ? value.trim() : '').slice(0, max);

export function parseLecturerLinkItems(raw) {
    if (typeof raw !== 'string') return { error: 'Add at least one link.' };
    const lines = raw.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (!lines.length) return { error: 'Add at least one link.' };
    if (lines.length > 50) return { error: 'A Link Set can contain up to 50 links.' };
    const items = [];
    for (let index = 0; index < lines.length; index += 1) {
        const separator = lines[index].indexOf('|');
        if (separator < 1) return { error: `Line ${index + 1}: use “Link title | https://address”.` };
        const label = clean(lines[index].slice(0, separator), 120);
        const address = clean(lines[index].slice(separator + 1), 2048);
        if (!label) return { error: `Line ${index + 1}: add a link title.` };
        let url;
        try { url = new URL(address); } catch { return { error: `Line ${index + 1}: enter a complete HTTPS link.` }; }
        if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
            return { error: `Line ${index + 1}: links must use HTTPS and cannot contain embedded credentials.` };
        }
        const host = url.hostname.toLowerCase();
        const linkType = host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be'
            ? 'yt'
            : host === 'drive.google.com' || host === 'docs.google.com' ? 'drive' : 'default';
        items.push({ label, description: '', url: url.toString(), linkType });
    }
    return { items };
}

export function validateLecturerLinkSet(body = {}, categories = []) {
    const title = clean(body.title, 160);
    const subjectTitle = clean(body.subjectTitle, 160);
    const description = clean(body.description, 1000);
    const category = clean(body.category, 255);
    const assignmentId = Number(body.assignmentId);
    const semester = Number(body.semester);
    const batch = clean(body.batch, 20);
    if (!title) return { error: 'Add a title for this Link Set.' };
    if (!subjectTitle) return { error: 'Add the subject or course name.' };
    if (!categories.some(item => item.slug === category)) return { error: 'Choose an active Resource category.' };
    if (!Number.isSafeInteger(assignmentId) || assignmentId < 1) return { error: 'Choose one of your active academic assignments.' };
    if (!Number.isInteger(semester) || semester < 0 || semester > 25) return { error: 'Choose a valid study period from 0 to 25.' };
    const parsed = parseLecturerLinkItems(body.links);
    if (parsed.error) return parsed;
    return { value: { title, subjectTitle, description, category, assignmentId, semester, batch }, items: parsed.items };
}
