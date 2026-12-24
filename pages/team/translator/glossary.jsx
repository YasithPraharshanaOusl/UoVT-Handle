import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';

const path = '/team/translator/glossary';
const clean = value => typeof value === 'string' && !/[\u0000-\u001F]/.test(value) ? value.trim() : '';

export default async function translatorGlossary(req, res) {
    const { store, user, languages } = req.translator;
    const canManage = user.role === 'admin';
    const selected = languages.find(item => item.code === req.query?.language) || languages[0];
    const action = selected ? `${path}?language=${encodeURIComponent(selected.code)}${canManage ? '&workspace=reviewer' : ''}` : path;
    if (req.method === 'POST') {
        if (!canManage || !selected || selected.code !== req.query?.language) return res.status(403).send('Glossary editing is unavailable for this language.');
        const source = clean(req.body?.source), target = clean(req.body?.target);
        if (!source || source.length > 120 || source.toLowerCase().length > 120 || target.length > 200) {
            return res.status(400).send('Enter an English term up to 120 characters and a translation up to 200 characters.');
        }
        if (req.body?.action === 'remove') await store.deleteTranslationTerm(selected.code, source);
        else if (req.body?.action === 'save' && target) await store.saveTranslationTerm(selected.code, source, target);
        else return res.status(400).send('Enter a glossary translation to save.');
        return res.redirect(303, action);
    }
    const terms = selected ? await store.listTranslationTerms(selected.code) : [];
    const body = `<section class="trn-panel"><form class="phrase-filters" method="GET" action="${path}">
        ${canManage ? '<input type="hidden" name="workspace" value="reviewer">' : ''}
        <label>Language<select name="language">${languages.map(item => `<option value="${e(item.code)}"${item === selected ? ' selected' : ''}>${e(item.name)}</option>`).join('')}</select></label>
        <button class="trn-secondary" type="submit">View</button></form>
        ${canManage && selected ? `<form class="trn-form phrase-filters" method="POST" action="${e(action)}">
            <label>English term<input name="source" maxlength="120" required></label>
            <label>Preferred translation<input name="target" maxlength="200" required></label>
            <button class="trn-primary" type="submit" name="action" value="save">Save term</button></form>` : ''}
        ${terms.length ? `<table class="trn-progress-table"><thead><tr><th scope="col">English term</th><th scope="col">Preferred translation</th>${canManage ? '<th scope="col">Actions</th>' : ''}</tr></thead>
            <tbody>${terms.map(term => `<tr><th scope="row">${e(term.source_term)}</th><td dir="auto">${e(term.target_term)}</td>
                ${canManage ? `<td><form class="phrase-filters" method="POST" action="${e(action)}"><input type="hidden" name="source" value="${e(term.source_term)}">
                    <label>Translation<input name="target" aria-label="Translation for ${e(term.source_term)}" maxlength="200" value="${e(term.target_term)}" required></label>
                    <button class="trn-secondary" type="submit" name="action" value="save">Update</button>
                    <button class="trn-secondary" type="submit" name="action" value="remove" formnovalidate>Remove</button></form></td>` : ''}</tr>`).join('')}</tbody></table>` : '<p>No glossary terms have been added for this language.</p>'}
        </section>`;
    return res.send(translatorShell({ title: 'Glossary', user, active: 'glossary', body }));
}
