// The picture of a subject card (S-08). A subject is not a table of its own: it is the links that share a category, a period and a
// subject name, so the picture is kept on those links (portal_resources.subject_image_url) and the card shows the first one that has it.
// What may be stored: nothing (the card shows the default picture), one of the sample pictures below, or a secure https:// address.
// An address is only ever used as the source of an <img>, which cannot run anything; it is still checked here so that nothing odd is stored.

export const MAX_IMAGE_LENGTH = 2048;
export const DEFAULT_PICTURE = '/subject-images/default.svg';
export const SAMPLE_PICTURES = [
    { value: '/subject-images/book.svg', label: 'Books' },
    { value: '/subject-images/code.svg', label: 'Code' },
    { value: '/subject-images/math.svg', label: 'Maths' },
    { value: '/subject-images/science.svg', label: 'Science lab' },
    { value: '/subject-images/network.svg', label: 'Networks' },
    { value: '/subject-images/design.svg', label: 'Design' }
];

export const STUDIO_PICTURES = [
    { value: '/subject-images/studio-water.webp', label: 'Fluid mechanics' },
    ...['Waves', 'Code', 'Mathematics', 'Electricity', 'Landscape', 'Structures', 'Layers', 'Science']
        .map(label => ({ value: '/subject-images/studio-' + label.toLowerCase() + '.svg', label }))
];

// { ok: true, value: null } clears the picture, { ok: true, value: '...' } sets it, { ok: false, error } is a message for the admin.
export function readSubjectImage(input) {
    const text = typeof input === 'string' ? input.trim() : '';
    if (!text) return { ok: true, value: null };
    if ([...SAMPLE_PICTURES, ...STUDIO_PICTURES].some(sample => sample.value === text)) return { ok: true, value: text };
    const error = 'The picture must be one of the sample pictures or a secure https:// address (up to ' + MAX_IMAGE_LENGTH + ' characters, no spaces).';
    if (text.length > MAX_IMAGE_LENGTH || /[\s\u0000-\u001f\u007f"'<>\\]/.test(text)) return { ok: false, error };
    let url;
    try { url = new URL(text); } catch { return { ok: false, error }; }
    // The text itself must start https://host (the URL parser would quietly repair https:///host, which is a typo, not an address).
    if (!/^https:\/\/[^/]/i.test(text) || url.protocol !== 'https:' || !url.hostname || url.username || url.password) return { ok: false, error };
    return { ok: true, value: url.href };
}
