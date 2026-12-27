import { escapeHtml as e } from '../../../lib/html.js';
import { isNonTranslatableSource } from '../../../lib/translation-source.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { loadPhraseLibrary, phraseEditor, phraseFilters, phraseId, phraseLibraryUrl, phrasePagination, phraseQueue, publishPhrase } from '../../../lib/phrase-library.js';

const path = '/team/admin/translations';
const notices = { published: 'Translation published.', cleared: 'Translation cleared.', added: 'Language added and enabled.', enabled: 'Language enabled.', disabled: 'Language disabled.' };

export default async function translationsPage(req, res) {
    const { portalStore: store, security } = req.app.locals;
    const wantsJson = String(req.headers?.accept || '').includes('application/json');
    try {
        if (!await adminMay(req, store, 'admin.translator.manage')) return res.redirect(302, '/team/admin/login');
        if (!['GET', 'HEAD', 'POST'].includes(req.method)) return res.status(405).send('Method not allowed.');
        await store.initialize();
        const actor = await adminUsername(store);
        const scope = 'admin-translations:' + actor;
        const csrf = `<input type="hidden" name="_csrf" value="${e(security.createCsrfToken(scope))}">`;
        const query = { ...req.query };
        let result;
        let unsaved;
        let saved;
        const languages = await store.getSiteLanguages();
        if (req.method === 'POST') {
            const body = req.body || {};
            if (!security.verifyCsrfToken(String(body._csrf || ''), scope)) {
                return res.status(403).send('This form has expired. Refresh the page and try again.');
            }
            if (body.action === 'save-phrase' || body.action === 'save-next') {
                if (!languages.some(item => item.code === query.language && item.code !== 'en')) {
                    result = { status: 400, message: 'Choose an available translation language.' };
                } else {
                    result = await publishPhrase(store, { id: phraseId(query.phrase), language: query.language, translation: body.translation, actor, checkPlaceholders: true });
                    if (typeof body.translation === 'string') unsaved = body.translation.slice(0, 4000);
                    saved = unsaved?.trim() ? 'published' : 'cleared';
                }
            } else if (body.action === 'add-language' || body.action === 'toggle-language') {
                result = await updateLanguage(store, body, actor);
                if (result.status === 200) {
                    query.language = body.code.trim().toLowerCase();
                    saved = body.action === 'add-language' ? 'added' : body.enabled === 'true' ? 'enabled' : 'disabled';
                }
            } else {
                result = { status: 400, message: 'Unknown translation action.' };
            }
            if (wantsJson) return res.status(result.status).json({ ok: result.status === 200, message: result.message });
            if (result.status === 200) {
                if (body.action === 'save-next' && unsaved?.trim()) {
                    return res.redirect(303, phraseLibraryUrl(path, {language:query.language,q:query.q,status:'missing',page:1,saved}) + '#phrase-edit');
                }
                const { language, q, status, page, phrase } = query;
                return res.redirect(303, phraseLibraryUrl(path, { language, q, status, page, phrase, saved }));
            }
            res.status(result.status);
        }
        if (typeof query.saved === 'string' && Object.hasOwn(notices, query.saved) && !result) {
            result = { status: 200, message: notices[query.saved] };
        }

        const library = await loadPhraseLibrary(store, languages, query, false);
        const { selected, state } = library;
        const index = library.result.items.findIndex(item=>item.id === selected?.id);
        const nextItem = library.result.items.slice(index + 1).find(item => !isNonTranslatableSource(item.source_text));
        const skip = nextItem ? phraseLibraryUrl(path,state,{phrase:nextItem.id}) : state.page < library.pageCount ? phraseLibraryUrl(path,state,{page:state.page+1,phrase:null}) : "";
        const editor = selected ? `<section class="trn-panel phrase-editor" id="phrase-edit"><div class="qa-editor-head"><h2>Edit translation</h2><a class="qa-editor-jump admin-secondary-button" href="#phrase-list">Choose phrase ↑</a></div>
            <form class="trn-form" method="POST" data-phrase-edit data-original="${e(selected.translations?.[state.language] || '')}"
                action="${e(phraseLibraryUrl(path, state, { phrase: selected.id }))}">${csrf}
                ${phraseEditor({ source: selected.source_text, target: result?.status >= 400 && Number(selected.id) === phraseId(query.phrase)
                    ? unsaved ?? selected.translations?.[state.language] : selected.translations?.[state.language], language: state.language })}
                <div class="qa-editor-actions"><button class="admin-button" name="action" value="save-phrase" data-save-phrase type="submit">Save</button><button class="admin-secondary-button" name="action" value="save-next" type="submit">Save &amp; next untranslated</button><a class="admin-secondary-button" data-phrase-skip${skip ? ` href="${e(skip)}#phrase-edit"` : ' hidden'}>Skip</a></div>
                <p data-phrase-editor-feedback role="status" aria-live="polite" hidden></p>
            </form></section>` : '';
        return res.send(`<!doctype html><html lang="en" translate="no"><head>
            <link href="/css/translator-workspace.css" rel="stylesheet">${adminHead('Translations')}</head><body>
            ${adminTopbar('translator')}<main id="admin-main" tabindex="-1" class="admin-container admin-translator-container qa-translations">
                <header class="admin-translator-heading"><div><h1>Translations</h1><p>Manage website languages and publish translated phrases.</p></div>
                    <a class="admin-button" href="/team/translator/phrases?workspace=reviewer&amp;language=${encodeURIComponent(state.language)}">Open translator workspace</a>
                </header>
                ${languageControls(languages, csrf)}
                <div data-admin-phrase-region>
                ${result ? `<p data-phrase-server-notice class="trn-notice ${result.status === 200 ? 'is-success' : 'is-error'}" role="${result.status === 200 ? 'status' : 'alert'}">${e(result.message)}</p>` : ''}
                <p data-phrase-feedback role="status" aria-live="polite" hidden></p>
                ${phraseFilters(path, library, false)}
                <div class="phrase-workspace">${phraseQueue(path, library, false, { editorAnchor: true, inlineSelection: true })}${editor}</div>
                ${phrasePagination(path, library)}
                </div>
            </main><script src="/js/admin-phrase-library.js" defer></script></body></html>`);
    } catch (error) {
        console.error('Admin translation tool error:', error);
        if (!res.headersSent && wantsJson) return res.status(500).json({ ok: false, message: 'The translation could not be saved. Please try again.' });
        if (!res.headersSent) return res.status(500).send(adminErrorPage({ active: 'translator', requestId: req.id, message: 'The translation tool is temporarily unavailable.' }));
    }
}

async function updateLanguage(store, body, actor) {
    const code = typeof body.code === 'string' ? body.code.trim().toLowerCase() : '';
    if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(code) || code.length > 32) return { status: 400, message: 'Enter a valid language code.' };
    if (body.action === 'add-language') {
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if (!name || name.length > 40 || /[\u0000-\u001F]/.test(name)) return { status: 400, message: 'Enter a language name of up to 40 characters.' };
        return await store.saveSiteLanguage({ code, name }, actor)
            ? { status: 200, message: 'Language added and enabled.' } : { status: 400, message: 'That language code already exists.' };
    }
    if (!['true', 'false'].includes(body.enabled)) return { status: 400, message: 'Choose whether to enable or disable the language.' };
    const enabled = body.enabled === 'true';
    return await store.setSiteLanguageEnabled(code, enabled, actor)
        ? { status: 200, message: enabled ? 'Language enabled.' : 'Language disabled.' }
        : { status: 400, message: 'English must remain enabled. Choose an available target language.' };
}

function languageControls(languages, csrf) {
    return `<details class="trn-panel phrase-editor qa-language-settings"><summary>Manage languages</summary>
        <form class="trn-filterbar phrase-filters" method="POST" action="${path}">${csrf}
            <input type="hidden" name="action" value="add-language">
            <label>Language code<input name="code" maxlength="32" pattern="[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*" placeholder="fr or zh-Hant" required></label>
            <label>Language name<input name="name" maxlength="40" required></label>
            <button class="admin-button" type="submit">Add language</button>
        </form>
        <div class="admin-users-table-wrap"><table class="admin-users-table">
            <caption class="admin-sr-only">Site languages and availability</caption>
            <thead><tr><th scope="col">Language</th><th scope="col">Status</th><th scope="col">Action</th></tr></thead>
            <tbody>${languages.map(item => `<tr><td>${e(item.name)} <code>${e(item.code)}</code>${item.code === 'en' ? ' (default)' : ''}</td>
                <td>${item.enabled ? 'Enabled' : 'Disabled'}</td><td>${item.code === 'en' ? 'Always enabled' :
                `<form method="POST" action="${path}">${csrf}<input type="hidden" name="action" value="toggle-language">
                <input type="hidden" name="code" value="${e(item.code)}"><button class="admin-button" name="enabled" value="${!item.enabled}" type="submit">${item.enabled ? 'Disable' : 'Enable'}</button></form>`}</td></tr>`).join('')}</tbody>
        </table></div>
    </details>`;
}
