import { isNonTranslatableSource } from './translation-source.js';
import { escapeHtml as e } from './html.js';
import { validateTranslationDraft } from './translator-validators.js';

const statuses = { all: 'All phrases', missing: 'Needs translation', translated: 'Translated' };
const sorts = { alphabetical: 'Alphabetical', recent: 'Recently updated', oldest: 'Oldest first' };
const pageSizes = [10, 25, 50, 100];
const text = value => typeof value === 'string' ? value.trim().slice(0, 200) : '';
export const phraseId = value => (typeof value === 'number' || typeof value === 'string' && /^\d+$/.test(value))
    && Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;

export async function loadPhraseLibrary(store, languages, query, advanced) {
    const targets = languages.filter(language => language.code !== 'en');
    const language = targets.find(item => item.code === query.language)?.code
        || targets.find(item => item.code === 'si')?.code || targets[0]?.code || '';
    const state = {
        language, q: text(query.q), status: typeof query.status === 'string' && Object.hasOwn(statuses, query.status) ? query.status : 'all',
        sort: advanced && typeof query.sort === 'string' && Object.hasOwn(sorts, query.sort) ? query.sort : 'alphabetical',
        pageSize: advanced && pageSizes.includes(Number(query.pageSize)) ? Number(query.pageSize) : 25,
        page: Math.min(phraseId(query.page) || 1, 100000), workspace: advanced && query.workspace === 'reviewer' ? 'reviewer' : ''
    };
    let stats = { total: 0, translated: 0, pending: 0, percentage: 0 };
    let result = { items: [], total: 0 };
    let pageCount = 1;
    if (language) {
        await store.addBuiltInPhrases?.();
        const options = { language, combinedSearch: state.q, status: state.status, sort: state.sort, limit: state.pageSize };
        [stats, result] = await Promise.all([
            store.getTranslationStats(language), store.getTranslations({ ...options, offset: (state.page - 1) * state.pageSize })
        ]);
        pageCount = Math.max(1, Math.ceil(result.total / state.pageSize));
        if (state.page > pageCount) {
            state.page = pageCount;
            result = await store.getTranslations({ ...options, offset: (state.page - 1) * state.pageSize });
        }
    }
    const requestedId = phraseId(query.phrase);
    let selected = result.items.find(item => Number(item.id) === requestedId);
    if (!selected && advanced && language && requestedId) {
        const lookup = await store.getTranslations({ language, phraseId: requestedId, limit: 1 });
        selected = lookup.items.find(item => Number(item.id) === requestedId);
    }
    if (!advanced && !selected) {
        const humanPhrases = result.items.filter(item => !isNonTranslatableSource(item.source_text));
        selected = humanPhrases.find(item => !item.translations?.[language]?.trim()) || humanPhrases[0];
    }
    selected ||= result.items[0];
    return { targets, stats, state, result, selected, pageCount };
}

export function phraseLibraryUrl(path, state, changes = {}) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...state, ...changes })) if (value) query.set(key, value);
    return `${path}?${query}`;
}

export function phraseFilters(path, { targets, state, stats }, advanced, { pills = false } = {}) {
    if (!targets.length) return '<p class="trn-empty">No translation languages are available.</p>';
    const options = (entries, selected) => entries.map(([value, label]) =>
        `<option value="${e(value)}"${String(value) === String(selected) ? ' selected' : ''}>${e(label)}</option>`).join('');
    // With status pills above the list, the form only carries the chosen status.
    const hide = label => pills ? `<span class="trn-sr">${label}</span>` : label;
    return `<form class="trn-filterbar phrase-filters" method="GET" action="${path}">
        ${state.workspace ? '<input type="hidden" name="workspace" value="reviewer">' : ''}
        <label>${hide('Language')}<select name="language">${options(targets.map(item => [item.code, item.name + (item.enabled ? '' : ' (disabled)')]), state.language)}</select></label>
        <label>${hide('Search')}<input type="search" name="q" maxlength="200" value="${e(state.q)}" placeholder="English or translated text"></label>
        ${pills ? `<input type="hidden" name="status" value="${e(state.status)}">`
        : `<label>Status<select name="status">${options(Object.entries(statuses), state.status)}</select></label>`}
        ${advanced ? `<details class="trn-filter-more"><summary>View</summary><div class="trn-menu">
            <label>Sort<select name="sort">${options(Object.entries(sorts), state.sort)}</select></label>
            <label>Per page<select name="pageSize">${options(pageSizes.map(size => [size, size]), state.pageSize)}</select></label></div></details>` : ''}
        <button type="submit" class="trn-secondary">Apply</button>
    </form>${pills ? '' : `
    <section class="phrase-progress" aria-label="Publication progress">
        <label>Completion <strong>${stats.percentage}%</strong><progress max="100" value="${stats.percentage}"></progress></label>
        ${advanced ? `<span>${stats.total} total</span><span>${stats.translated} translated</span><span>${stats.pending} pending</span>` : ''}
    </section>`}`;
}

// One control for status and progress: each pill filters the list and shows its library-wide count.
export function phraseStatusPills(path, { state, stats }) {
    const items = [['all', 'All', stats.total, 'All phrases'], ['missing', 'Pending', stats.pending, 'Phrases that still need a translation'],
        ['translated', 'Done', stats.translated, `Translated phrases (${Number(stats.percentage) || 0}% complete)`]];
    return `<nav class="pl-status" aria-label="Show phrases">${items.map(([status, label, count, tip]) =>
        `<a href="${e(phraseLibraryUrl(path, state, { status, page: 1 }))}" title="${e(tip)}"${state.status === status ? ' aria-current="true"' : ''}>${label}${state.q ? '' : ` <b>${Number(count) || 0}</b>`}</a>`).join('')}</nav>`;
}

export function phraseQueue(path, { state, result, selected }, canDelete, { editorAnchor = false, inlineSelection = false, compact = false } = {}) {
    if (!result.items.length) return '<p class="trn-empty">No matching phrases.</p>';
    return `<section class="trn-panel phrase-queue" aria-label="Phrase library"${editorAnchor ? ' id="phrase-list"' : ''}>
        ${editorAnchor ? '<div class="qa-editor-head"><h2>Phrase library</h2><a class="qa-editor-jump admin-secondary-button" href="#phrase-edit">Go to editor ↓</a></div>' : ''}
        ${canDelete ? `${compact ? '<details class="trn-queue-bulk"><summary>Select to delete</summary>' : ''}
            <form method="POST" action="${e(phraseLibraryUrl(path, state))}" id="phrase-delete" data-confirm="Delete the selected phrases and all of their translations?">
            <label><input type="checkbox" data-select-visible> Select visible</label>
            <button class="trn-secondary" type="submit" name="action" value="bulk-delete">Delete selected</button></form>${compact ? '</details>' : ''}` : ''}
        <ul class="trn-queue-list">${result.items.map(item => `<li>
            ${canDelete ? `<input form="phrase-delete" type="checkbox" name="phraseIds" value="${e(item.id)}" aria-label="Select ${e(item.source_text)}" data-select-phrase>` : ''}
            <a href="${e(phraseLibraryUrl(path, state, { phrase: item.id }))}${editorAnchor ? '#phrase-edit' : ''}"${item === selected ? ' aria-current="true"' : ''}${inlineSelection ? ` data-inline-phrase data-translation="${e(item.translations?.[state.language] || '')}" data-technical="${isNonTranslatableSource(item.source_text)}"` : ''}>
                <span class="trn-queue-copy"><span>${e(item.source_text)}</span><small data-state="${isNonTranslatableSource(item.source_text) ? 'technical' : item.translations?.[state.language]?.trim() ? 'translated' : 'missing'}">${isNonTranslatableSource(item.source_text) ? 'Technical / no translation needed' : item.translations?.[state.language]?.trim() ? 'Translated' : 'Needs translation'}</small></span>
            </a></li>`).join('')}</ul>
    </section>`;
}

export function phrasePagination(path, { state, pageCount }) {
    if (pageCount <= 1) return '';
    const link = (page, label) => `<a class="trn-secondary"${page > state.page ? ' data-phrase-next-page' : ''} href="${e(phraseLibraryUrl(path, state, { page }))}">${label}</a>`;
    return `<nav class="phrase-pagination" aria-label="Phrase pages">
        ${state.page > 1 ? link(state.page - 1, 'Previous') : ''}
        <span>Page ${state.page} of ${pageCount}</span>
        ${state.page < pageCount ? link(state.page + 1, 'Next') : ''}</nav>`;
}

export function phraseEditor({ source, target, published = '', language, readOnly = false, advanced = false, meta = '', sourceFoot = '' }) {
    return `<div class="trn-editor-columns">
        <section class="trn-source-editor"><label class="trn-column-label" for="phrase-source">English source</label>${meta}
            <textarea id="phrase-source" data-toolkit-source rows="6" readonly lang="en">${e(source)}</textarea>
            ${advanced ? '<p data-source-count class="trn-muted"></p><p dir="auto" data-source-highlights hidden></p><button type="button" class="trn-secondary" data-copy="source">Copy source</button>' : ''}
            ${published ? `<div class="trn-published-reference"><strong>Currently published</strong><p dir="auto" lang="${e(language)}">${e(published)}</p></div>` : ''}${sourceFoot}
        </section>
        <section class="trn-target-editor"><label class="trn-column-label" for="phrase-target">Translation</label>
            <textarea id="phrase-target" name="translation" data-toolkit-target rows="6" maxlength="4000" dir="auto" lang="${e(language)}"${readOnly ? ' readonly' : ''}>${e(target)}</textarea>
            ${advanced ? '<p data-target-count class="trn-muted"></p><button type="button" class="trn-secondary" data-copy="target">Copy translation</button>' : ''}
        </section></div>`;
}

export async function publishPhrase(store, { id, language, translation, actor, checkPlaceholders = false }) {
    if (!id || typeof translation !== 'string' || translation.trim().length > 4000 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(translation)) {
        return { status: 400, message: 'Choose a phrase and enter a valid translation of up to 4,000 characters.' };
    }
    const source = await store.getTranslationSource(id);
    if (!source || /[\u0D80-\u0DFF]/.test(source)) return { status: 404, message: 'This source phrase is unavailable.' };
    const value = translation.trim();
    if (checkPlaceholders && value) {
        const validated = validateTranslationDraft({ sourceText: source, translation: value });
        if (validated.error) return { status: 400, message: validated.error };
    }
    if (!await store.publishExistingTranslation({ id, language, translation: value }, actor)) {
        return { status: 409, message: 'This phrase is no longer available.' };
    }
    return { status: 200, message: value ? 'Translation published.' : 'Translation cleared.' };
}
