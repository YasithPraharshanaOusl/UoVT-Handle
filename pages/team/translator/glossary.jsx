import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';

const path = '/team/translator/glossary';
const clean = value => typeof value === 'string' && !/[\u0000-\u001F]/.test(value) ? value.trim() : '';
const pageSize = 50;
const glyph = d => `<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

export default async function translatorGlossary(req, res) {
    const { store, user, languages, csrfToken } = req.translator;
    const canManage = user.role === 'admin';
    const selected = languages.find(item => item.code === req.query?.language) || languages[0];
    const tab = req.query?.tab === 'guide' ? 'guide' : 'terms';
    const q = clean(req.query?.q).slice(0, 120);
    const page = /^[1-9]\d{0,6}$/.test(String(req.query?.page)) ? Number(req.query.page) : 1;
    const url = (kind = tab, extra = {}) => path + '?' + new URLSearchParams({
        ...(selected ? {language:selected.code} : {}), ...(canManage ? {workspace:'reviewer'} : {}), tab:kind, ...extra
    });
    const action = url('terms', {q, page});
    if (req.method === 'POST') {
        if (!canManage || !selected || selected.code !== req.query?.language) return res.status(403).send('Glossary editing is unavailable for this language.');
        const source = clean(req.body?.source), target = clean(req.body?.target);
        if (!source || source.length > 120 || source.toLowerCase().length > 120 || target.length > 200) {
            return res.status(400).send('Enter an English term up to 120 characters and a translation up to 200 characters.');
        }
        if (req.body?.action === 'remove') await store.deleteTranslationTerm(selected.code, source);
        else if (req.body?.action === 'save' && target) await store.saveTranslationTerm(selected.code, source, target);
        else return res.status(400).send('Enter a glossary translation to save.');
        return res.redirect(303, url('terms',{q,page,saved:'1'}));
    }
    const languagePicker = `<form class="lr-filter" method="GET" action="${path}">
        ${canManage ? '<input type="hidden" name="workspace" value="reviewer">' : ''}
        <input type="hidden" name="tab" value="${tab}">
        <label>Language<select name="language">${languages.map(item => `<option value="${e(item.code)}"${item === selected ? ' selected' : ''}>${e(item.name)}</option>`).join('')}</select></label>
        ${tab === 'terms' ? `<label>Search terms<input type="search" name="q" maxlength="120" value="${e(q)}" placeholder="English or translated term"></label>` : ''}
        <button class="trn-secondary" type="submit" aria-label="Apply language and search" title="Apply language and search">${glyph('M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0m-2 5 6 6')}</button>
        ${q && tab === 'terms' ? `<a class="trn-secondary" href="${e(url('terms'))}">Clear</a>` : ''}</form>`;
    const tabs = `<nav class="lr-tabs" aria-label="Language resources">
        <a href="${e(url('terms'))}"${tab === 'terms' ? ' aria-current="page"' : ''}>${glyph('M4 4h5l3 2 3-2h5v15h-5l-3 2-3-2H4zM12 6v15')} Glossary</a>
        <a href="${e(url('guide'))}"${tab === 'guide' ? ' aria-current="page"' : ''}>${glyph('M5 3h14v18H5zM8 7h8M8 11h8M8 15h6')} Style guide</a>
        <a class="lr-back" href="/team/translator/phrases${selected ? '?' + e(new URLSearchParams({language:selected.code,...(canManage ? {workspace:'reviewer'} : {})}).toString()) : ''}">Phrase library →</a></nav>`;
    let content = '<p class="trn-empty">No languages available.</p>';
    if (selected && tab === 'guide') {
        const guide = await store.getTranslationGuide(selected.code) || '';
        const guideAction = '/team/translator/style-guide?' + new URLSearchParams({language:selected.code,workspace:'reviewer'});
        content = `<section class="trn-panel lr-guide"><h2>Writing guidelines</h2><p class="trn-muted">Available inside the Phrase Library. Record approved terminology, writing conventions and examples for your team.</p>
            ${canManage ? `<form class="trn-form" method="POST" action="${e(guideAction)}"><label>Language guidelines<textarea name="guide" dir="auto" lang="${e(selected.code)}" rows="12" maxlength="4000" placeholder="Add your team’s writing guidelines…">${e(guide)}</textarea></label>
            <div class="lr-actions">${!guide ? '<button class="trn-secondary" type="button" data-guide-template hidden>Use starter guidelines</button>' : ''}<span data-guide-count aria-live="off">${guide.length.toLocaleString()} / 4,000</span><button class="trn-primary" type="submit">Save guide</button></div></form>` : guide ? `<div class="trn-guide-text" dir="auto" lang="${e(selected.code)}">${e(guide)}</div>` : '<p>No style guide has been added for this language.</p>'}</section>`;
    } else if (selected) {
        const result = await store.browseTranslationTerms(selected.code, q, pageSize, (page - 1) * pageSize);
        const more = result.length > pageSize;
        const terms = result.slice(0, pageSize);
        content = `<section class="trn-panel lr-glossary">
            <header class="lr-header"><div><h2>Preferred terms</h2><p class="trn-muted">Used for terminology suggestions and quality checks in the Phrase Library.</p></div></header>
            ${canManage ? `<details class="lr-add"${!terms.length && !q && page === 1 ? ' open' : ''}><summary>${glyph('M12 4v16M4 12h16')} Add term</summary><form class="trn-form lr-term-form" method="POST" action="${e(action)}">
                <label>English term<input name="source" maxlength="120" required lang="en"></label>
                <label>Preferred translation<input name="target" maxlength="200" required dir="auto" lang="${e(selected.code)}"></label>
                <button class="trn-primary" type="submit" name="action" value="save">Save term</button><p class="trn-muted">Saving an existing English term updates its preferred translation.</p></form></details>` : ''}
            ${terms.length ? `<div class="lr-term-list"><div class="lr-term-head"><span>English term</span><span>Preferred translation</span></div>
                ${terms.map(term => `<article class="lr-term"><strong lang="en">${e(term.source_term)}</strong><span lang="${e(selected.code)}" dir="auto">${e(term.target_term)}</span>
                ${canManage ? `<details class="lr-edit"><summary title="Edit term" aria-label="Edit ${e(term.source_term)}">${glyph('M4 17v3h3L20 7l-3-3zM14 7l3 3')}</summary>
                <form class="trn-form" method="POST" action="${e(action)}"><input type="hidden" name="source" value="${e(term.source_term)}">
                    <label>Preferred translation<input name="target" aria-label="Translation for ${e(term.source_term)}" maxlength="200" value="${e(term.target_term)}" required dir="auto" lang="${e(selected.code)}"></label>
                    <div class="lr-actions"><button class="trn-primary" type="submit" name="action" value="save">Save changes</button>
                    <button class="trn-secondary" type="submit" name="action" value="remove" formnovalidate data-remove-term>Remove term</button></div></form></details>` : ''}</article>`).join('')}</div>` : `<p class="trn-empty">${q || page > 1 ? 'No matching terms on this page.' : 'No glossary terms yet. Add reviewed terms to help your team translate consistently.'}</p>`}
            <footer class="lr-pagination">${page > 1 ? `<a class="trn-secondary" href="${e(url('terms',{q,page:page-1}))}" aria-label="Previous page" title="Previous page">‹</a>` : ''}<span>Page ${page}${terms.length ? ` · ${(page-1)*pageSize+1}–${(page-1)*pageSize+terms.length}` : ''}</span>${more ? `<a class="trn-secondary" href="${e(url('terms',{q,page:page+1}))}" aria-label="Next page" title="Next page">›</a>` : ''}</footer>
        </section>`;
    }
    const body = `<div class="lr-workspace">${tabs}${languagePicker}${req.query?.saved === '1' ? '<p class="trn-notice is-success" role="status">Changes saved.</p>' : ''}${content}</div>`;
    return res.send(translatorShell({ title:'Language resources', user, active:'glossary', body, csrfToken, styles:['/css/translator-resources.css'], scripts:['/js/translator-resources.js'] }));
}
