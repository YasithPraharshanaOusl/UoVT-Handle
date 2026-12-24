import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';
import { validateTranslationDraft } from '../../../lib/translator-validators.js';

const path = '/team/translator/drafts';

export default async function translatorDrafts(req, res) {
    const { user, languages, store } = req.translator;
    const selected = languages.find(item => item.code === req.body?.language);
    const language = selected || languages[0];
    const find = typeof req.body?.find === 'string' ? req.body.find : '';
    const replacement = typeof req.body?.replacement === 'string' ? req.body.replacement : '';
    const action = req.body?.action;
    let changes = [], message = '';
    if (req.method === 'POST') {
        if (!selected || !find || find.length > 120 || replacement.length > 400 || !['preview', 'apply'].includes(action)) {
            return res.status(400).send('Choose an assigned language and enter text to find.');
        }
        const matches = await store.findTranslatorDrafts(user.id, selected.code, find);
        changes = matches.map(draft => {
            const translation = draft.draft_text.replaceAll(find, () => replacement);
            const checked = validateTranslationDraft({ sourceText: draft.source_text, translation, requireText: true });
            return { draft, checked, translation, key: `${draft.id}:${draft.revision_no}` };
        });
        if (action === 'apply') {
            const values = Array.isArray(req.body?.drafts) ? req.body.drafts : [req.body?.drafts];
            const chosen = new Set(values.filter(value => typeof value === 'string' && /^\d+:\d+$/.test(value)));
            if (!chosen.size || chosen.size > 100) return res.status(400).send('Select up to 100 drafts from the preview.');
            let saved = 0;
            for (const item of changes) {
                if (chosen.has(item.key) && !item.checked.error && await store.saveTranslationDraft({
                    translatorId: user.id, batchId: item.draft.batch_id, workId: item.draft.id, translation: item.translation,
                    actor: user.username, expectedRevision: Number(item.draft.revision_no)
                })) saved++;
            }
            message = `${saved} drafts updated. ${chosen.size - saved} skipped because they changed or did not pass validation.`;
            changes = [];
        } else if (!changes.length) message = 'No editable drafts matched.';
    }
    const body = `<section class="trn-panel phrase-editor"><form class="phrase-filters" method="POST" action="${path}">
        <label>Language<select name="language">${languages.map(item => `<option value="${e(item.code)}"${item === language ? ' selected' : ''}>${e(item.name)}</option>`).join('')}</select></label>
        <label>Find exact text<input name="find" value="${e(find)}" maxlength="120" required></label>
        <label>Replace with<input name="replacement" value="${e(replacement)}" maxlength="400"></label>
        <button class="trn-primary" type="submit" name="action" value="preview">Preview</button></form>
        ${message ? `<p role="status">${e(message)}</p>` : ''}</section>
        ${changes.length ? `<form class="trn-panel trn-form" method="POST" action="${path}">
            <input type="hidden" name="language" value="${e(language.code)}"><input type="hidden" name="find" value="${e(find)}">
            <input type="hidden" name="replacement" value="${e(replacement)}">
            ${changes.map(item => `<article><label><input type="checkbox" name="drafts" value="${e(item.key)}"${item.checked.error ? ' disabled' : ''}> ${e(item.draft.source_text)}</label>
                <div class="trn-editor-columns"><p dir="auto">${e(item.draft.draft_text)}</p><p dir="auto">${e(item.translation)}</p></div>
                ${item.checked.error ? `<p>${e(item.checked.error)}</p>` : ''}</article>`).join('')}
            <button class="trn-primary" name="action" value="apply" type="submit">Update selected drafts</button></form>` : ''}`;
    return res.send(translatorShell({ title: 'Find and replace drafts', user, active: 'drafts', body }));
}
