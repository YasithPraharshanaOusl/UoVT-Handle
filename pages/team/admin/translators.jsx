import { isNonTranslatableSource } from '../../../lib/translation-source.js';
import { escapeHtml as e } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { hashPassword } from '../../../lib/password-hash.js';
import { validateTranslatorAccount } from '../../../lib/translator-validators.js';

const HERE = '/team/admin/translators';
const idOf = value => /^\d{1,12}$/.test(String(value || '')) ? Number(value) : 0;
const valuesOf = value => (Array.isArray(value) ? value : value == null ? [] : [value]).map(String);
const emailOk = value => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export default async function translatorAccountsPage(req, res) {
    const store = req.app.locals.portalStore;
    if (!await adminMay(req, store, 'admin.translators.manage')) return res.redirect(302, '/team/admin/login');
    const actor = (await adminUsername(store)) || 'admin';
    const go = (message, error = false, language = '') => res.redirect(303, HERE + '?' + new URLSearchParams({
        [error ? 'err' : 'ok']: message,
        ...(language ? { language } : {})
    }).toString());

    try {
        await store.initialize();
        if (req.method === 'POST') {
            const body = req.body || {};
            const action = String(body.action || '');
            const id = idOf(body.id);
            if (action === 'create') {
                const validated = validateTranslatorAccount({
                    username: body.username,
                    displayName: body.displayName,
                    email: body.email,
                    password: body.password,
                    languageCodes: body.languageCodes
                });
                if (validated.error) return go(validated.error, true);
                const data = validated.value;
                if (!emailOk(data.email)) return go('Enter a valid email address or leave it blank.', true);
                const hashed = await hashPassword(data.password);
                const created = await store.createTranslator({
                    username: data.username, displayName: data.displayName, email: data.email || null,
                    passwordSalt: hashed.salt, passwordHash: hashed.hash,
                    languageCodes: data.languageCodes, actor
                });
                await store.recordSecurityEvent({
                    eventType: 'translator_created', actor, subject: created.username,
                    detail: 'Translator account created with assigned target languages.'
                });
                return go('Translator account created. They must change the temporary password after signing in.');
            }
            if (!id) return go('Choose a valid Translator account.', true);
            const translator = await store.findTranslatorById(id);
            if (!translator) return go('Translator account not found.', true);
            if (action === 'status') {
                const status = String(body.status || '');
                if (!['active', 'suspended', 'deactivated'].includes(status)) return go('Choose a valid Translator status.', true);
                if (!await store.setTranslatorStatus(id, status)) return go('The Translator account could not be updated.', true);
                await store.recordSecurityEvent({
                    eventType: 'translator_status_changed', actor, subject: translator.username,
                    severity: status === 'active' ? 'info' : 'warning',
                    detail: 'Translator account status changed to ' + status + '.'
                });
                return go('Translator account status updated. Sessions were revoked when access was reduced.');
            }
            if (action === 'password') {
                const password = String(body.password || '');
                if (password.length < 12 || password.length > 128 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
                    return go('Use a temporary password of at least 12 characters containing letters and numbers.', true);
                }
                const hashed = await hashPassword(password);
                if (!await store.changeTranslatorPassword(id, hashed.salt, hashed.hash, { mustChange: true })) {
                    return go('The temporary password could not be reset.', true);
                }
                await store.recordSecurityEvent({
                    eventType: 'translator_password_reset', actor, subject: translator.username,
                    severity: 'warning', detail: 'Admin reset the Translator password; a change is required at next sign-in.'
                });
                return go('Temporary password reset. The Translator must change it at next sign-in.');
            }
            if (action === 'languages') {
                try {
                    await store.setTranslatorLanguages(id, valuesOf(body.languageCodes), actor);
                } catch (error) {
                    if (error instanceof TypeError) return go(error.message, true);
                    throw error;
                }
                await store.recordSecurityEvent({
                    eventType: 'translator_languages_changed', actor, subject: translator.username,
                    detail: 'Admin updated the Translator target-language assignments.'
                });
                return go('Translator language assignments updated.');
            }
            if (action === 'assign-batch') {
                const language = String(body.language || '').trim().toLowerCase();
                const phraseIds = valuesOf(body.phraseIds).map(idOf).filter(Boolean);
                try {
                    const batch = await store.createTranslationBatch({
                        translatorId: idOf(body.translatorId), language,
                        title: String(body.title || ''), instructions: String(body.instructions || ''),
                        dueDate: body.dueDate || null, phraseIds, actor
                    });
                    const assignee = await store.findTranslatorById(idOf(body.translatorId));
                    await store.recordSecurityEvent({
                        eventType: 'translator_batch_assigned', actor, subject: assignee?.username || String(body.translatorId),
                        detail: 'Admin assigned ' + batch.phraseCount + ' translation phrase(s) in language ' + language + '.'
                    });
                    return go('Task assigned with ' + batch.phraseCount + ' phrase(s).', false, language);
                } catch (error) {
                    if (error instanceof TypeError) return go(error.message, true, language);
                    throw error;
                }
            }
            return go('Unsupported Translator management action.', true);
        }

        const allLanguages = await store.getSiteLanguages({ includeDisabled: false });
        const languages = allLanguages.filter(row => row.code !== 'en');
        const requestedLanguage = String(req.query?.language || '').trim().toLowerCase();
        const selectedLanguage = languages.some(row => row.code === requestedLanguage)
            ? requestedLanguage : languages.some(row => row.code === 'si') ? 'si' : languages[0]?.code || '';
        const sourceSearch = String(req.query?.sourceSearch || '').trim().slice(0, 120);
        const [translators, phraseResult] = await Promise.all([
            store.listTranslators(),
            selectedLanguage ? store.getTranslations({
                language: selectedLanguage, sourceSearch, status: 'all',
                sort: 'alphabetical', limit: 100, offset: 0
            }) : Promise.resolve({ items: [], total: 0 })
        ]);

        const notice = req.query?.ok
            ? '<p class="admin-alert success" role="status">' + e(String(req.query.ok).slice(0, 240)) + '</p>'
            : req.query?.err ? '<p class="admin-alert error" role="alert">' + e(String(req.query.err).slice(0, 240)) + '</p>' : '';
        const languageChecks = languages.map(language =>
            '<label class="trn-admin-check"><input type="checkbox" name="languageCodes" value="' + e(language.code) + '"' +
            (language.code === 'si' ? ' checked' : '') + '><span><strong>' + e(language.name) + '</strong><small>' + e(language.code) + '</small></span></label>'
        ).join('');
        const accounts = translators.map(row => {
            const assigned = row.languages.map(item => item.code);
            const options = languages.map(language =>
                '<label class="trn-admin-check"><input type="checkbox" name="languageCodes" value="' + e(language.code) + '"' +
                (assigned.includes(language.code) ? ' checked' : '') + '><span><strong>' + e(language.name) + '</strong><small>' + e(language.code) + '</small></span></label>'
            ).join('');
            const statusClass = row.status === 'active' ? 'is-active' : row.status === 'suspended' ? 'is-warning' : 'is-muted';
            return `<article class="trn-admin-account">
                <header><span class="trn-admin-avatar">${e(String(row.display_name || row.username).slice(0,1).toUpperCase())}</span>
                    <div><h3>${e(row.display_name)}</h3><p>@${e(row.username)} · ${e(row.email || 'No email')}</p></div>
                    <span class="trn-status ${statusClass}">${e(row.status)}</span>
                </header>
                <div class="trn-admin-account-stats"><span><b>${Number(row.work?.task_count || 0)}</b> task phrases</span><span><b>${Number(row.work?.submitted_count || 0)}</b> awaiting review</span><span><b>${Number(row.work?.published_count || 0)}</b> published</span><span><b>${Number(row.work?.returned_count || 0)}</b> returned</span></div>
                <div class="p3-controls"><span><strong>${Number(row.work?.actionable_count || 0)}</strong> actionable phrases in open batches</span><span><strong>${Number(row.work?.overdue_count || 0)}</strong> overdue actionable phrases</span></div><div class="trn-admin-account-languages"><strong>Assigned languages</strong><span>${row.languages.map(item => e(item.name)).join(' · ') || 'No languages assigned'}</span></div>
                <details class="trn-admin-details"><summary>Manage account</summary><div class="trn-admin-manage-grid">
                    <form method="POST" action="${HERE}" class="trn-admin-form"><input type="hidden" name="action" value="status"><input type="hidden" name="id" value="${Number(row.id)}"><label>Account status<select name="status"><option value="active"${row.status === 'active' ? ' selected' : ''}>Active</option><option value="suspended"${row.status === 'suspended' ? ' selected' : ''}>Suspended</option><option value="deactivated"${row.status === 'deactivated' ? ' selected' : ''}>Deactivated</option></select></label><button class="admin-secondary-button" type="submit">Save status</button></form>
                    <form method="POST" action="${HERE}" class="trn-admin-form"><input type="hidden" name="action" value="password"><input type="hidden" name="id" value="${Number(row.id)}"><label>Temporary password<input type="password" name="password" minlength="12" maxlength="128" autocomplete="new-password" required></label><button class="admin-secondary-button" type="submit">Reset password</button></form>
                    <form method="POST" action="${HERE}" class="trn-admin-form trn-admin-language-form"><input type="hidden" name="action" value="languages"><input type="hidden" name="id" value="${Number(row.id)}"><strong>Language access</strong><div class="trn-admin-check-grid">${options}</div><button class="admin-secondary-button" type="submit">Save languages</button></form>
                </div></details>
            </article>`;
        }).join('');

        const phraseRows = phraseResult.items.filter(item => !isNonTranslatableSource(item.source_text)).map(item => {
            const published = item.translations?.[selectedLanguage] || '';
            return `<label class="trn-admin-phrase"><input type="checkbox" name="phraseIds" form="translationBatchForm" value="${Number(item.id)}"><span><strong>${e(item.source_text)}</strong><small>${published ? 'Current translation: ' + e(published) : 'Not translated yet'}</small></span><code>#${Number(item.id)}</code></label>`;
        }).join('');
        const translatorOptions = translators.map(row =>
            '<option value="' + Number(row.id) + '" data-languages="' + e(row.languages.map(item => item.code).join(',')) + '">' +
            e(row.display_name + ' · @' + row.username) + '</option>'
        ).join('');
        const body = `<!doctype html><html lang="en"><head>${adminHead('Translators')}<link href="/css/management-workspace.css" rel="stylesheet"><link href="/css/translator-workspace.css" rel="stylesheet"><link href="/css/translator-admin.css" rel="stylesheet"></head><body>
            ${adminTopbar('translators')}
            <main id="admin-main" tabindex="-1" class="admin-container mgmt-page trn-admin-page">
                <header class="mgmt-page-head"><div><p class="mgmt-eyebrow">LANGUAGE TEAM MANAGEMENT</p><h1>Translators</h1><p>Create Translator accounts, grant language access and assign phrase batches for review.</p></div><span class="trn-count">${translators.length} accounts</span></header>
                ${notice}
                <div data-p1-views data-p1-default="${req.query?.language || req.query?.sourceSearch ? 'translator-assign' : 'translator-accounts'}"><nav class="am-tabs p1-view-nav" aria-label="Translator management"><button type="button" data-p1-tab="translator-accounts">Accounts</button><button type="button" data-p1-tab="translator-create">Add translator</button><button type="button" data-p1-tab="translator-assign">Assignments</button></nav>
                <section data-p1-view="translator-create" class="mw-content-card trn-admin-create"><div class="mw-card-heading"><div><h2>Create a Translator account</h2><p>Translators have a separate login and can work only on the languages and tasks assigned here.</p></div></div>
                    <form method="POST" action="${HERE}" class="trn-admin-create-grid"><input type="hidden" name="action" value="create">
                        <label>Username<input name="username" minlength="3" maxlength="40" pattern="(?:[A-Za-z0-9._]|-)+" autocomplete="off" required></label>
                        <label>Display name<input name="displayName" minlength="2" maxlength="80" required></label>
                        <label>Email (optional)<input name="email" type="email" maxlength="254"></label>
                        <label>Temporary password<input name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required><small>12+ characters, letters and numbers.</small></label>
                        <fieldset><legend>Language access</legend><div class="trn-admin-check-grid">${languageChecks || '<p>No additional languages are enabled yet. Add one in the Admin Translator panel.</p>'}</div></fieldset>
                        <button class="admin-button" type="submit">Create Translator</button>
                    </form>
                </section>
                <section data-p1-view="translator-accounts" class="mw-content-card trn-admin-accounts"><div class="mw-card-heading"><div><h2>Translator accounts</h2><p>Suspending or deactivating an account immediately revokes its Translator sessions.</p></div></div>
                    ${accounts || '<p class="mw-empty">No Translator accounts have been created yet.</p>'}
                </section>
                <section data-p1-view="translator-assign" class="mw-content-card trn-admin-assign"><div class="mw-card-heading"><div><h2>Assign translation work</h2><p>Choose one target language, select phrases and assign them to a Translator with access to that language.</p></div></div>
                    <form method="GET" action="${HERE}" class="trn-admin-filter"><label>Target language<select name="language" onchange="this.form.submit()">${languages.map(language => '<option value="' + e(language.code) + '"' + (language.code === selectedLanguage ? ' selected' : '') + '>' + e(language.name) + '</option>').join('')}</select></label><label>Find English source<input name="sourceSearch" maxlength="120" value="${e(sourceSearch)}" placeholder="Search phrases"></label><button class="admin-secondary-button" type="submit">Find phrases</button></form>
                    <form method="POST" action="${HERE}" id="translationBatchForm" class="trn-admin-batch-form"><input type="hidden" name="action" value="assign-batch">
                        <div class="trn-admin-batch-grid"><label>Assign to<select name="translatorId" id="translatorAssignee" required><option value="">Choose Translator</option>${translatorOptions}</select></label>
                            <label>Task title<input name="title" maxlength="160" placeholder="e.g. Sinhala — Student dashboard phrases" required></label>
                            <label>Due date<input name="dueDate" type="date"></label>
                            <label>Instructions<input name="instructions" maxlength="2000" placeholder="Optional language or context guidance"></label>
                            <input type="hidden" name="language" value="${e(selectedLanguage)}">
                        </div>
                        <div class="trn-admin-phrase-heading"><strong>Available English phrases</strong><span>${phraseResult.total} matches · up to 100 retrieved; non-translatable entries excluded</span></div>
                        <div class="trn-admin-phrase-list">${phraseRows || '<p class="mw-empty">No eligible phrases on this result page. Search for a different source phrase.</p>'}</div>
                        <footer><label><input type="checkbox" id="selectAllTranslationPhrases"> Select all shown phrases</label><button class="admin-button" type="submit" ${!phraseRows || !translators.length ? 'disabled' : ''}>Assign selected phrases →</button></footer>
                    </form>
                </section>
                </div>
                <p class="trn-admin-footnote">Use Translations for website languages and Translation review to review drafts.</p>
            </main>
            <script>
                (() => {
                    const language = document.querySelector('input[name="language"]')?.value || '';
                    const assignee = document.getElementById('translatorAssignee');
                    const filterAssignees = () => {
                        if (!assignee) return;
                        [...assignee.options].forEach(option => {
                            if (!option.value) return;
                            const allowed = (option.dataset.languages || '').split(',');
                            option.hidden = !allowed.includes(language);
                            option.disabled = option.hidden;
                            if (option.selected && option.disabled) assignee.value = '';
                        });
                    };
                    filterAssignees();
                    document.getElementById('selectAllTranslationPhrases')?.addEventListener('change', event => {
                        document.querySelectorAll('input[name="phraseIds"][form="translationBatchForm"]').forEach(input => { input.checked = event.target.checked; });
                    });
                    document.querySelectorAll('form.trn-admin-language-form').forEach(form => {
                        const button = form.querySelector('button[type="submit"]');
                        form.addEventListener('submit', event => {
                            if (!form.querySelector('input[name="languageCodes"]:checked')) {
                                event.preventDefault();
                                alert('Select at least one language for this Translator.');
                            }
                        });
                    });
                })();
            </script>
            </body></html>`;
        return res.send(body);
    } catch (error) {
        console.error('Translator account page failed:', error);
        return res.status(503).send(adminErrorPage({ active: 'translators', requestId: req.id, message: 'Translator accounts are unavailable right now.' }));
    }
}
