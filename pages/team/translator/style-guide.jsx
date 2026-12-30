import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';

const path = '/team/translator/style-guide';

export default async function translatorStyleGuide(req, res) {
    const { user, languages, store } = req.translator;
    const manager = user.role === 'admin';
    const language = languages.find(item => item.code === req.query?.language) || languages[0];
    const action = path + '?' + new URLSearchParams({ language: language?.code || '', workspace: manager ? 'reviewer' : '' });
    if (req.method === 'POST') {
        if (!manager || !language || language.code !== req.query?.language) return res.status(403).send('Guide editing is unavailable.');
        const guide = req.body?.guide;
        if (typeof guide !== 'string' || guide.length > 4000 || guide.includes('\u0000')) return res.status(400).send('Enter a style guide of up to 4,000 characters.');
        await store.saveTranslationGuide(language.code, guide.trim());
        return res.redirect(303, action);
    }
    if (req.headers?.['x-phrase-guide'] === '1') {
        if (!language || language.code !== req.query?.language) return res.status(403).send('Language unavailable.');
        res.set('Cache-Control','private, no-store');
        return res.json({ language:language.code, owner:(manager ? 'reviewer:' : 'translator:') + user.username,
            guide:await store.getTranslationGuide(language.code) || '' });
    }
    const guide = language ? await store.getTranslationGuide(language.code) : '';
    const body = `<section class="trn-panel"><form class="phrase-filters" method="GET" action="${path}">
        ${manager ? '<input type="hidden" name="workspace" value="reviewer">' : ''}
        <label>Language<select name="language">${languages.map(item => `<option value="${e(item.code)}"${item === language ? ' selected' : ''}>${e(item.name)}</option>`).join('')}</select></label>
        <button class="trn-secondary" type="submit">View guide</button></form>
        ${guide ? `<p class="trn-guide-text" dir="auto">${e(guide)}</p>` : '<p>No style guide has been added for this language.</p>'}
        ${manager && language ? `<form class="trn-form" method="POST" action="${e(action)}"><label>Language guidelines<textarea name="guide" dir="auto" rows="8" maxlength="4000">${e(guide)}</textarea></label>
            <button class="trn-primary" type="submit">Save guide</button></form>` : ''}</section>`;
    return res.send(translatorShell({ title: 'Style guide', user, active: 'style-guide', body }));
}
