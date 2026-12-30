import { helpButton, translatorHelp } from '../../../lib/translator-help.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';

export default async function translatorAdmin(req, res) {
    const store = req.app.locals.portalStore;
    if (!await adminMay(req, store, 'admin.translator.manage')) return res.redirect(303, '/team/admin/login');
    const username = await adminUsername(store);
    res.set('Cache-Control', 'private, no-store');
    const waiting = Promise.resolve().then(() => store.countSubmittedTranslations()).catch(error => {
        console.error('Translation count unavailable', error.code || 'unknown');
        return null;
    });
    let coverage = [];
    try {
        const languages = (await store.getSiteLanguages()).filter(language => language.code !== 'en');
        coverage = await Promise.all(languages.map(async language => ({ language, stats: await store.getTranslationStats(language.code) })));
    } catch (error) {
        console.error('Translator coverage summary unavailable:', error.code || 'unknown');
    }
    const coveragePanel = `<section class="trn-panel trn-coverage-summary"><div class="trn-panel-heading"><div><h2>Language coverage</h2><p>Published phrases in the library, not live-page coverage.</p></div></div>
        ${coverage.length ? coverage.map(({ language, stats }) => `<article><div class="trn-coverage-label"><strong>${e(language.name)}</strong><span>${Number(stats.percentage)||0}% published</span></div><progress max="100" value="${Math.min(100,Math.max(0,Number(stats.percentage)||0))}" aria-label="${e(language.name)} publication progress"></progress><div class="trn-coverage-detail"><span>${Number(stats.translated)||0} translated · ${Number(stats.pending)||0} pending · ${Number(stats.total)||0} total</span><a class="trn-secondary" href="/team/translator/phrases?workspace=reviewer&amp;language=${encodeURIComponent(language.code)}&amp;status=missing">View untranslated library phrases</a></div></article>`).join('') : '<p>Language coverage is currently unavailable.</p>'}</section>`;
    const count = await waiting;
    const modules = [
        ['Language resources', 'Look up preferred terms or edit writing guidelines.', '/team/translator/glossary?workspace=reviewer'],
        ['Missing translations', 'Find unlisted phrases and assign work.', '/team/translator/missing-phrases?workspace=reviewer'],
        ['Accounts & assignments', 'Manage translators, languages and tasks.', '/team/admin/translators'],
        ['Languages & phrases', 'Enable or disable website languages.', '/team/admin/translations']
    ];
    const body = `<div class="lr-workspace">
        <div class="lr-head"><p>Choose how you want to work.</p>${helpButton}</div>
        <div class="lr-start">
            <a href="/team/translator/phrases?workspace=reviewer"><h2>Phrase library <span aria-hidden="true">→</span></h2>
                <p>Translate a phrase yourself. Saving and publishing makes it live.</p></a>
            <a href="/team/admin/translation-review"><h2>Review &amp; publish <span aria-hidden="true">→</span></h2>
                <strong>${count === null ? 'Review count unavailable' : count === 0 ? 'No drafts waiting' : count.toLocaleString('en') + (count === 1 ? ' draft waiting' : ' drafts waiting')}</strong>
                <p>Check submitted translations and approve or return them.</p></a>
        </div>
        <section class="trn-panel lr-manage"><h2>Manage translations</h2>
        ${modules.map(([title, description, href]) => `<a href="${href}"><strong>${e(title)}</strong><span>${e(description)}</span><b aria-hidden="true">→</b></a>`).join('')}</section>
        ${coveragePanel}
        <div class="lr-head"><p class="trn-muted">Translators sign in with their own accounts.</p><a class="trn-secondary" href="/team/translator/login">Translator login</a></div>
    </div>${translatorHelp(true)}`;
    return res.send(translatorShell({ title: 'Admin oversight', user: { name: username || 'Admin', role: 'admin' }, active: 'admin', body,
        styles:['/css/translator-resources.css'], scripts:['/js/translator-resources.js'] }));
}
