import { escapeHtml } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';

const MAX_TRANSLATION_LENGTH = 4000;
const PAGE_SIZES = [10, 25, 50, 100];

export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.translator.manage')) return res.redirect(302, '/team/admin/login');
        if (!['GET', 'POST'].includes(req.method)) return res.status(405).send('Method not allowed.');
        await store.initialize();

        let message = '';
        let messageType = 'success';
        let preferredLanguage = req.query?.language;
        const wantsJson = acceptsJson(req);
        if (req.method === 'POST') {
            const action = req.body?.action;
            if (action === 'save-phrase') {
                const sourceText = normalizeText(req.body?.sourceText);
                const languages = await store.getSiteLanguages();
                const targetLanguage = normalizeLanguageCode(req.body?.targetLanguage);
                const translation = normalizeText(req.body?.translation, true);
                preferredLanguage = targetLanguage;
                if (!sourceText || translation === null) {
                    [message, messageType] = [`The source phrase and translation must be no more than ${MAX_TRANSLATION_LENGTH} characters.`, 'error'];
                } else if (!targetLanguage || targetLanguage === 'en' || !languages.some(language => language.code === targetLanguage)) {
                    [message, messageType] = ['Choose an available translation language.', 'error'];
                } else if (await store.saveTranslation({ sourceText, translations: { [targetLanguage]: translation } }, await adminUsername(req.app.locals.portalStore))) {
                    message = translation ? 'Translation saved.' : 'Translation cleared; this phrase will display in English for that language.';
                } else {
                    [message, messageType] = ['The translation could not be saved.', 'error'];
                }
            } else if (action === 'add-language') {
                const code = normalizeLanguageCode(req.body?.code);
                const name = normalizeLanguageName(req.body?.name);
                preferredLanguage = code || preferredLanguage;
                if (!code || !name) {
                    [message, messageType] = ['Enter a valid language code (for example, fr or zh-Hant) and a name of up to 40 characters.', 'error'];
                } else if (await store.saveSiteLanguage({ code, name }, await adminUsername(req.app.locals.portalStore))) {
                    message = 'Language added and enabled. Add phrase translations below to make it available to visitors.';
                } else {
                    [message, messageType] = ['That language code already exists. Enable it from the language list if needed.', 'error'];
                }
            } else if (action === 'toggle-language') {
                const code = normalizeLanguageCode(req.body?.code);
                preferredLanguage = code || preferredLanguage;
                const enabled = req.body?.enabled === 'true';
                if (!code) {
                    [message, messageType] = ['Language code is invalid.', 'error'];
                } else if (await store.setSiteLanguageEnabled(code, enabled, await adminUsername(req.app.locals.portalStore))) {
                    message = enabled ? 'Language enabled for visitors.' : 'Language disabled for visitors. Its translations have been kept.';
                } else {
                    [message, messageType] = ['English must remain enabled, or the language could not be found.', 'error'];
                }
            } else if (action === 'delete-phrase') {
                const id = parsePositiveId(req.body?.id);
                preferredLanguage = normalizeLanguageCode(req.body?.targetLanguage) || preferredLanguage;
                if (!id) {
                    [message, messageType] = ['Phrase ID is invalid.', 'error'];
                } else if (await store.deleteTranslation(id)) {
                    message = 'Phrase removed.';
                } else {
                    [message, messageType] = ['That phrase could not be found.', 'error'];
                }
            } else if (action === 'bulk-delete') {
                preferredLanguage = normalizeLanguageCode(req.body?.targetLanguage) || preferredLanguage;
                const rawIds = Array.isArray(req.body?.phraseIds) ? req.body.phraseIds : [req.body?.phraseIds];
                const ids = rawIds.map(parsePositiveId);
                if (!rawIds.length || rawIds.length > 100 || ids.some(id => !id)) {
                    [message, messageType] = ['Select between 1 and 100 valid phrases to delete.', 'error'];
                } else {
                    const deleted = await store.deleteTranslations(ids);
                    message = `${deleted} phrase${deleted === 1 ? '' : 's'} deleted.`;
                }
            } else {
                [message, messageType] = ['Unknown language settings action.', 'error'];
            }
            if (wantsJson) return res.status(messageType === 'success' ? 200 : 400).json({ ok: messageType === 'success', message });
        }

        const languages = await store.getSiteLanguages();
        const targetLanguages = languages.filter(language => language.code !== 'en');
        const requestedLanguage = normalizeLanguageCode(preferredLanguage || req.body?.targetLanguage);
        const selectedLanguage = targetLanguages.some(language => language.code === requestedLanguage)
            ? requestedLanguage
            : targetLanguages.find(language => language.code === 'si')?.code || targetLanguages[0]?.code || '';
        const sourceSearch = normalizeSearch(req.method === 'POST' ? req.body?.sourceSearch : req.query?.sourceSearch);
        const translationSearch = normalizeSearch(req.method === 'POST' ? req.body?.translationSearch : req.query?.translationSearch);
        const status = ['all', 'missing', 'translated'].includes(req.method === 'POST' ? req.body?.status : req.query?.status)
            ? (req.method === 'POST' ? req.body?.status : req.query?.status)
            : 'all';
        const sort = ['alphabetical', 'recent', 'oldest'].includes(req.method === 'POST' ? req.body?.sort : req.query?.sort)
            ? (req.method === 'POST' ? req.body?.sort : req.query?.sort)
            : 'alphabetical';
        const pageSize = parsePageSize(req.method === 'POST' ? req.body?.pageSize : req.query?.pageSize);
        const requestedPage = parsePage(req.method === 'POST' ? req.body?.page : req.query?.page);
        if (selectedLanguage) await store.addBuiltInPhrases?.(); // phrases added by a newer version reach a database that was prepared earlier
        const [stats, result] = selectedLanguage
            ? await Promise.all([
                store.getTranslationStats(selectedLanguage),
                store.getTranslations({
                language: selectedLanguage,
                sourceSearch,
                translationSearch,
                status,
                sort,
                limit: pageSize,
                offset: (requestedPage - 1) * pageSize
                })
            ])
            : [{ total: 0, translated: 0, pending: 0, percentage: 0 }, { items: [], total: 0 }];
        const pageCount = Math.max(1, Math.ceil(result.total / pageSize));
        const page = Math.min(requestedPage, pageCount);
        const pageResult = page === requestedPage ? result : await store.getTranslations({
            language: selectedLanguage,
            sourceSearch,
            translationSearch,
            status,
            sort,
            limit: pageSize,
            offset: (page - 1) * pageSize
        });
        const translations = pageResult.items;
        return res.send(renderTranslatorPage({
            translations,
            languages,
            targetLanguages,
            selectedLanguage,
            sourceSearch,
            translationSearch,
            status,
            sort,
            pageSize,
            page,
            pageCount,
            total: result.total,
            stats,
            message,
            messageType
        }));
    } catch (error) {
        console.error('Admin translation tool error:', error);
        if (acceptsJson(req) && !res.headersSent) return res.status(500).json({ ok: false, message: 'The translation could not be saved. Please try again.' });
        if (!res.headersSent) return res.status(500).send(adminErrorPage({ active: 'translator', requestId: req.id, message: 'The translation tool is temporarily unavailable.' }));
    }
}

function renderTranslatorPage({
    translations, languages, targetLanguages, selectedLanguage, sourceSearch, translationSearch,
    status, sort, pageSize, page, pageCount, total, stats, message, messageType
}) {
    const activeLanguage = targetLanguages.find(language => language.code === selectedLanguage);
    const stateFields = `<input type="hidden" name="targetLanguage" value="${escapeHtml(selectedLanguage)}">
        <input type="hidden" name="sourceSearch" value="${escapeHtml(sourceSearch)}">
        <input type="hidden" name="translationSearch" value="${escapeHtml(translationSearch)}">
        <input type="hidden" name="status" value="${escapeHtml(status)}">
        <input type="hidden" name="sort" value="${escapeHtml(sort)}">
        <input type="hidden" name="pageSize" value="${pageSize}">
        <input type="hidden" name="page" value="${page}">`;
    const languageRows = languages.map(language => `<tr>
        <td><strong>${escapeHtml(language.name)}</strong> <code>${escapeHtml(language.code)}</code>${language.code === 'en' ? ' (default)' : ''}</td>
        <td><span class="admin-language-state ${language.enabled ? 'is-enabled' : 'is-disabled'}">${language.enabled ? 'Enabled' : 'Disabled'}</span></td>
        <td>${language.code === 'en' ? '<span>Always enabled</span>' : `<form method="POST" action="/team/admin/translator">
            <input type="hidden" name="action" value="toggle-language">
            <input type="hidden" name="code" value="${escapeHtml(language.code)}">
            <input type="hidden" name="enabled" value="${language.enabled ? 'false' : 'true'}">
            <button class="${language.enabled ? 'admin-danger-button' : 'admin-button'}" type="submit">${language.enabled ? 'Disable' : 'Enable'}</button>
        </form>`}</td>
    </tr>`).join('');
    const phraseRows = translations.length
        ? translations.map(item => {
            const translatedText = item.translations?.[selectedLanguage] || '';
            const isTranslated = Boolean(translatedText.trim());
            const id = escapeHtml(String(item.id));
            const editorId = `translation-${id}`;
            return `<article class="admin-phrase-card" data-phrase-card data-translated="${isTranslated}" data-phrase-id="${id}">
                <label class="admin-phrase-select" aria-label="Select phrase ${id}">
                    <input form="bulkDeleteForm" type="checkbox" name="phraseIds" value="${id}" data-phrase-select>
                    <span>Phrase #${id}</span>
                </label>
                <form class="admin-translation-row" method="POST" action="/team/admin/translator" data-translation-form>
                    <input type="hidden" name="action" value="save-phrase">
                    ${stateFields}
                    <input type="hidden" name="sourceText" value="${escapeHtml(item.source_text)}">
                    <div class="admin-translation-source">
                        <span class="admin-translation-label">English source</span>
                        <p>${escapeHtml(item.source_text)}</p>
                        <span class="admin-translation-status ${isTranslated ? 'is-complete' : 'is-missing'}" data-translation-badge>${isTranslated ? 'Translated' : 'Needs translation'}</span>
                    </div>
                    <label class="admin-translation-field" for="${editorId}">
                        <span>${escapeHtml(activeLanguage?.name || selectedLanguage)} translation</span>
                        <textarea id="${editorId}" name="translation" maxlength="${MAX_TRANSLATION_LENGTH}" rows="2" data-original="${escapeHtml(translatedText)}" data-translation-input placeholder="Enter the translation">${escapeHtml(translatedText)}</textarea>
                    </label>
                    <div class="admin-translation-actions">
                        <button class="admin-button" type="submit"><span data-save-label>Save</span></button>
                        <span class="admin-phrase-feedback" role="status" aria-live="polite" data-save-feedback></span>
                    </div>
                </form>
                <form class="admin-phrase-delete" method="POST" action="/team/admin/translator" data-delete-form>
                    <input type="hidden" name="action" value="delete-phrase">
                    ${stateFields}
                    <input type="hidden" name="id" value="${id}">
                    <button class="admin-danger-button" type="submit" aria-label="Delete phrase ${id}">Delete</button>
                </form>
            </article>`;
        }).join('')
        : `<div class="admin-translation-empty"><strong>${total ? 'No phrases match these filters' : 'No phrases found'}</strong><span>${total ? 'Try another search or clear the filters.' : 'Add an English phrase to begin.'}</span></div>`;

    const pageStart = total ? (page - 1) * pageSize + 1 : 0;
    const pageEnd = Math.min(page * pageSize, total);
    const paginationLink = targetPage => {
        const query = new URLSearchParams({
            language: selectedLanguage,
            sourceSearch,
            translationSearch,
            status,
            sort,
            pageSize: String(pageSize),
            page: String(targetPage)
        });
        return `/team/admin/translator?${query}`;
    };
    const pagination = `<nav class="admin-translation-pagination" aria-label="Phrase pages">
        <span>Showing ${pageStart.toLocaleString()}–${pageEnd.toLocaleString()} of ${total.toLocaleString()} phrases</span>
        <div class="admin-translation-page-controls">
            ${page > 1 ? `<a class="admin-button" href="${escapeHtml(paginationLink(page - 1))}" data-page-link>Previous</a>` : '<span class="admin-button is-disabled" aria-disabled="true">Previous</span>'}
            <span class="admin-translation-page-indicator" aria-current="page">Page ${page.toLocaleString()} of ${pageCount.toLocaleString()}</span>
            ${page < pageCount ? `<a class="admin-button" href="${escapeHtml(paginationLink(page + 1))}" data-page-link>Next</a>` : '<span class="admin-button is-disabled" aria-disabled="true">Next</span>'}
        </div>
    </nav>`;
    const completion = stats.total ? Math.round((stats.translated / stats.total) * 100) : 0;

    return `<!DOCTYPE html>
<html lang="en" translate="no">
<head>${adminHead('Languages and translations')}</head>
<body>
    ${adminTopbar('translator')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-translator-container" data-language-name="${escapeHtml(activeLanguage?.name || 'the selected language')}">
        <header class="admin-translator-heading">
            <div><p class="admin-eyebrow">LOCALIZATION</p><h1>Translation management</h1>
                <p>Review and translate phrases one language at a time. Untranslated content remains in English.</p></div>
            <details class="admin-language-management">
                <summary>Manage languages <span>${languages.length}</span></summary>
                <form class="admin-translation-form" method="POST" action="/team/admin/translator">
                    <input type="hidden" name="action" value="add-language">
                    <label>Language code<input name="code" type="text" maxlength="20" pattern="[a-z]{2,3}(-[a-z0-9]{2,8})*" placeholder="fr or zh-Hant" required></label>
                    <label>Language name<input name="name" type="text" maxlength="40" placeholder="French" required></label>
                    <button class="admin-button" type="submit">Add language</button>
                </form>
                <div class="admin-users-table-wrap"><table class="admin-users-table">
                    <caption class="admin-sr-only">Languages on this site</caption>
                    <thead><tr><th scope="col">Language</th><th scope="col">Status</th><th scope="col">Action</th></tr></thead>
                    <tbody>${languageRows}</tbody>
                </table></div>
            </details>
        </header>
        ${message ? `<div class="admin-alert ${messageType}" role="${messageType === 'success' ? 'status' : 'alert'}">${escapeHtml(message)}</div>` : ''}

        <section class="admin-translation-overview" aria-label="Translation progress">
                <article><span>Total phrases</span><strong>${stats.total.toLocaleString()}</strong></article>
                <article><span>Translated</span><strong data-stat-translated data-total="${stats.total}" data-value="${stats.translated}">${stats.translated.toLocaleString()}</strong></article>
                <article><span>Pending</span><strong data-stat-pending data-value="${stats.pending}">${stats.pending.toLocaleString()}</strong></article>
            <article class="admin-translation-progress-card">
                    <div><span>Completion</span><strong data-completion-percent>${completion}%</strong></div>
                    <progress data-completion-progress value="${completion}" max="100" aria-label="${completion}% translated"></progress>
                    <small data-completion-detail>${stats.translated.toLocaleString()} of ${stats.total.toLocaleString()} phrases in ${escapeHtml(activeLanguage?.name || 'the selected language')}</small>
            </article>
        </section>

            <section class="admin-translations-list" data-filter-status="${escapeHtml(status)}">
            <div class="admin-translation-toolbar-heading">
                <div><h2>Phrase library</h2><p>Find a phrase, update its translation, and save. Changes in one language do not affect others.</p></div>
            </div>
            <form class="admin-translation-filters" method="GET" action="/team/admin/translator" data-filter-form>
                <label>Language
                    <select name="language" required>${targetLanguages.map(language => `<option value="${escapeHtml(language.code)}"${language.code === selectedLanguage ? ' selected' : ''}>${escapeHtml(language.name)}${language.enabled ? '' : ' (disabled)'}</option>`).join('')}</select>
                </label>
                <label>English source
                    <input name="sourceSearch" type="search" maxlength="200" value="${escapeHtml(sourceSearch)}" placeholder="Search English phrases">
                </label>
                <label>${escapeHtml(activeLanguage?.name || 'Translation')} text
                    <input name="translationSearch" type="search" maxlength="200" value="${escapeHtml(translationSearch)}" placeholder="Search translations">
                </label>
                <label>Status
                    <select name="status">
                        <option value="all"${status === 'all' ? ' selected' : ''}>All phrases</option>
                        <option value="missing"${status === 'missing' ? ' selected' : ''}>Needs translation</option>
                        <option value="translated"${status === 'translated' ? ' selected' : ''}>Translated</option>
                    </select>
                </label>
                <label>Sort
                    <select name="sort">
                        <option value="alphabetical"${sort === 'alphabetical' ? ' selected' : ''}>Alphabetical</option>
                        <option value="recent"${sort === 'recent' ? ' selected' : ''}>Recently updated</option>
                        <option value="oldest"${sort === 'oldest' ? ' selected' : ''}>Oldest first</option>
                    </select>
                </label>
                <label>Per page
                    <select name="pageSize">${PAGE_SIZES.map(size => `<option value="${size}"${size === pageSize ? ' selected' : ''}>${size}</option>`).join('')}</select>
                </label>
                <input type="hidden" name="page" value="1">
                <div class="admin-translation-filter-actions">
                    <button class="admin-button" type="submit">Apply filters</button>
                    <a href="/team/admin/translator?language=${encodeURIComponent(selectedLanguage)}" data-page-link>Clear filters</a>
                </div>
            </form>
            <form id="bulkDeleteForm" method="POST" action="/team/admin/translator" data-bulk-form>
                <input type="hidden" name="action" value="bulk-delete">
                ${stateFields}
                <div class="admin-translation-bulkbar">
                    <label><input type="checkbox" data-select-visible> Select visible</label>
                    <span data-selection-count>0 selected</span>
                    <button class="admin-danger-button" type="submit" data-bulk-delete disabled>Delete selected</button>
                </div>
            </form>
            ${pagination}
            <div class="admin-phrase-list" id="translationRows" data-phrase-list>${phraseRows}</div>
            ${pagination}
        </section>
    </main>
    <script>
        (() => {
            const filterForm = document.querySelector('[data-filter-form]');
            const bulkForm = document.querySelector('[data-bulk-form]');
            const selectVisible = document.querySelector('[data-select-visible]');
            const selectedCount = document.querySelector('[data-selection-count]');
            const bulkDelete = document.querySelector('[data-bulk-delete]');
            const translatedStat = document.querySelector('[data-stat-translated]');
            const hasDirtyForms = () => [...document.querySelectorAll('[data-translation-form]')].some(form => form.dataset.dirty === 'true');
            const warnUnsaved = event => {
                if (!hasDirtyForms()) return;
                event.preventDefault();
                event.returnValue = '';
            };
            window.addEventListener('beforeunload', warnUnsaved);

            function updateSelection() {
                const visibleCards = [...document.querySelectorAll('[data-phrase-card]')];
                const checked = [...document.querySelectorAll('[data-phrase-select]:checked')];
                selectedCount.textContent = checked.length + ' selected';
                bulkDelete.disabled = checked.length === 0;
                selectVisible.checked = visibleCards.length > 0 && checked.length === visibleCards.length;
                selectVisible.indeterminate = checked.length > 0 && checked.length < visibleCards.length;
            }
            document.querySelectorAll('[data-phrase-select]').forEach(input => input.addEventListener('change', updateSelection));
            selectVisible.addEventListener('change', () => {
                document.querySelectorAll('[data-phrase-select]').forEach(input => { input.checked = selectVisible.checked; });
                updateSelection();
            });
            bulkForm.addEventListener('submit', event => {
                if (hasDirtyForms()) {
                    event.preventDefault();
                    document.querySelector('[data-translation-form][data-dirty="true"] [data-translation-input]')?.focus();
                    return;
                }
                const count = document.querySelectorAll('[data-phrase-select]:checked').length;
                if (!count || !window.confirm('Delete ' + count + ' selected phrase' + (count === 1 ? '' : 's') + '? This also removes all translations for them.')) {
                    event.preventDefault();
                }
            });
            document.querySelectorAll('[data-delete-form]').forEach(form => form.addEventListener('submit', event => {
                if (hasDirtyForms()) {
                    event.preventDefault();
                    document.querySelector('[data-translation-form][data-dirty="true"] [data-translation-input]')?.focus();
                    return;
                }
                if (!window.confirm('Delete this phrase and all its translations?')) event.preventDefault();
            }));
            document.querySelectorAll('[data-page-link]').forEach(link => link.addEventListener('click', event => {
                if (!hasDirtyForms()) return;
                event.preventDefault();
                document.querySelector('[data-translation-form][data-dirty="true"] [data-translation-input]')?.focus();
            }));
            filterForm.addEventListener('submit', event => {
                if (!hasDirtyForms()) return;
                event.preventDefault();
                document.querySelector('[data-translation-form][data-dirty="true"] [data-translation-input]')?.focus();
            });
            document.querySelectorAll('[data-translation-form]').forEach(form => {
                const input = form.querySelector('[data-translation-input]');
                const button = form.querySelector('button[type="submit"]');
                const label = form.querySelector('[data-save-label]');
                const feedback = form.querySelector('[data-save-feedback]');
                const badge = form.closest('[data-phrase-card]').querySelector('[data-translation-badge]');
                const markDirty = () => {
                    form.dataset.dirty = String(input.value !== input.dataset.original);
                    feedback.textContent = form.dataset.dirty === 'true' ? 'Unsaved changes' : '';
                    label.textContent = form.dataset.dirty === 'true' ? 'Save changes' : 'Save';
                };
                input.addEventListener('input', markDirty);
                form.addEventListener('submit', async event => {
                    event.preventDefault();
                    if (form.dataset.saving === 'true' || form.dataset.dirty !== 'true') return;
                    form.dataset.saving = 'true';
                    button.disabled = true;
                    label.textContent = 'Saving…';
                    feedback.textContent = '';
                    feedback.classList.remove('is-error');
                    try {
                        const response = await fetch(form.action, {
                            method: 'POST',
                            body: new URLSearchParams(new FormData(form)),
                            credentials: 'same-origin',
                            headers: { Accept: 'application/json' }
                        });
                        const result = await response.json();
                        if (!response.ok || !result.ok) throw new Error(result.message || 'Could not save this translation.');
                        input.dataset.original = input.value;
                        form.dataset.dirty = 'false';
                        const nowTranslated = Boolean(input.value.trim());
                        const wasTranslated = form.closest('[data-phrase-card]').dataset.translated === 'true';
                        form.closest('[data-phrase-card]').dataset.translated = String(nowTranslated);
                        badge.textContent = nowTranslated ? 'Translated' : 'Needs translation';
                        badge.classList.toggle('is-complete', nowTranslated);
                        badge.classList.toggle('is-missing', !nowTranslated);
                        feedback.textContent = result.message;
                        label.textContent = 'Saved';
                        if (nowTranslated !== wasTranslated && translatedStat) {
                            const total = Number(translatedStat.dataset.total);
                            const nextCount = Number(translatedStat.dataset.value) + (nowTranslated ? 1 : -1);
                            translatedStat.dataset.value = String(nextCount);
                            translatedStat.textContent = nextCount.toLocaleString();
                            const percent = total ? Math.round(nextCount * 100 / total) : 0;
                            document.querySelector('[data-completion-percent]').textContent = percent + '%';
                            document.querySelector('[data-completion-progress]').value = percent;
                            document.querySelector('[data-completion-progress]').setAttribute('aria-label', percent + '% translated');
                            document.querySelector('[data-completion-detail]').textContent = nextCount.toLocaleString() + ' of ' + total.toLocaleString() + ' phrases in ' + document.querySelector('[data-language-name]').dataset.languageName;
                            const pending = document.querySelector('[data-stat-pending]');
                            pending.textContent = Math.max(total - nextCount, 0).toLocaleString();
                            pending.dataset.value = String(Math.max(total - nextCount, 0));
                        }
                        if (document.querySelector('[data-filter-status]')?.dataset.filterStatus === 'missing' && nowTranslated) {
                            form.closest('[data-phrase-card]').remove();
                            if (!document.querySelector('[data-phrase-card]')) {
                                document.querySelector('[data-phrase-list]').innerHTML = '<div class="admin-translation-empty"><strong>All matching phrases are translated</strong><span>Choose another filter to keep working.</span></div>';
                            }
                        }
                        updateSelection();
                    } catch (error) {
                        feedback.textContent = error.message || 'Could not save this translation.';
                        feedback.classList.add('is-error');
                        label.textContent = 'Retry save';
                    } finally {
                        form.dataset.saving = 'false';
                        button.disabled = false;
                    }
                });
            });
            document.addEventListener('keydown', event => {
                const input = event.target.closest?.('[data-translation-input]');
                if (!input) return;
                const form = input.closest('[data-translation-form]');
                if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                    event.preventDefault();
                    form.requestSubmit();
                } else if (event.altKey && event.key === 'ArrowDown') {
                    event.preventDefault();
                    if (form.dataset.dirty === 'true') {
                        form.querySelector('[data-save-feedback]').textContent = 'Save this translation before moving to the next phrase.';
                        return;
                    }
                    const editors = [...document.querySelectorAll('[data-translation-input]')];
                    editors[editors.indexOf(input) + 1]?.focus();
                }
            });
            updateSelection();
        })();
    </script>
</body>
</html>`;
}

function normalizeSearch(value) {
    return typeof value === 'string' ? value.trim().slice(0, 200) : '';
}

function parsePage(value) {
    const page = Number(value);
    return Number.isSafeInteger(page) && page > 0 ? Math.min(page, 100000) : 1;
}

function parsePageSize(value) {
    const size = Number(value);
    return PAGE_SIZES.includes(size) ? size : 25;
}

function acceptsJson(req) {
    return String(req.headers?.accept || req.get?.('accept') || '').includes('application/json');
}

function normalizeText(value, allowEmpty = false) {
    if (allowEmpty && (value === undefined || value === null)) return '';
    if (typeof value !== 'string') return null;
    const text = value.trim();
    if (allowEmpty && !text) return '';
    return text.length > 0 && text.length <= MAX_TRANSLATION_LENGTH && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)
        ? text
        : null;
}

function normalizeLanguageCode(value) {
    if (typeof value !== 'string') return null;
    const code = value.trim().toLowerCase();
    return /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(code) ? code : null;
}

function normalizeLanguageName(value) {
    if (typeof value !== 'string') return null;
    const name = value.trim();
    return name.length > 0 && name.length <= 40 && !/[\u0000-\u001F]/.test(name) ? name : null;
}

function parsePositiveId(value) {
    if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}
