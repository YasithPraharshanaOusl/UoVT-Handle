// The batch a lecture video or other link was made for ("20/21", "24", "2023"). Optional free text: new batches appear without any setup,
// so nothing here is a fixed list. Kept in one place so the admin form, the representative form, the bulk import and the filter agree.

export const MAX_BATCH_LENGTH = 20;

// The value the admin Batch filter uses for "links that have no batch recorded" (never a real batch: it starts with an underscore).
export const NO_BATCH = '__none';

// Letters and digits first; then letters, digits, spaces and a few separators people really type (20/21, 2020-21, B 24, 20.21).
const BATCH_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ./,&+-]*$/;

/**
 * Reads what was typed into a Batch box.
 * Empty is fine (the field is optional): { ok: true, value: null }.
 * @returns {{ ok: true, value: string|null } | { ok: false, error: string }}
 */
export function readBatch(input) {
    if (input === undefined || input === null) return { ok: true, value: null };
    if (typeof input !== 'string') return { ok: false, error: 'The batch must be text, for example 20/21 or 24.' };
    const value = input.replace(/\s+/g, ' ').trim();
    if (!value) return { ok: true, value: null };
    if (value.length > MAX_BATCH_LENGTH) return { ok: false, error: `The batch can have at most ${MAX_BATCH_LENGTH} characters.` };
    if (!BATCH_PATTERN.test(value)) return { ok: false, error: 'The batch can use letters, numbers, spaces and / - . only, for example 20/21 or 24.' };
    return { ok: true, value };
}

/** How a batch is written beside a link: "Batch 20/21". Empty when there is none. */
export function batchLabel(batch) {
    const value = typeof batch === 'string' ? batch.trim() : '';
    return value ? `Batch ${value}` : '';
}

/** Newest batch first in a list: the one that starts with the biggest number ("24" before "20/21" before "2019"); then A to Z. */
export function sortBatches(batches) {
    const lead = value => { const match = /\d+/.exec(value); return match ? Number(match[0]) : -1; };
    // "2021" and "21" are both the 2021 batch; two-digit batches are compared as 20xx so 24 sorts above 2023.
    const year = value => { const n = lead(value); return n >= 0 && n < 100 ? 2000 + n : n; };
    return [...new Set((batches || []).filter(Boolean))].sort((a, b) => year(b) - year(a) || a.localeCompare(b));
}
