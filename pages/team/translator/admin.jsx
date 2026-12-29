import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';

export default async function translatorAdmin(req, res) {
    const store = req.app.locals.portalStore;
    if (!await adminMay(req, store, 'admin.translator.manage')) return res.redirect(303, '/team/admin/login');
    const username = await adminUsername(store);
    let coverage = [];
    try {
        const languages = (await store.getSiteLanguages()).filter(language => language.code !== 'en');
        coverage = await Promise.all(languages.map(async language => ({ language, stats: await store.getTranslationStats(language.code) })));
    } catch (error) {
        console.error('Translator coverage summary unavailable:', error.code || 'unknown');
    }
    const coveragePanel = `<section class="trn-panel trn-coverage-summary"><div class="trn-panel-heading"><div><h2>Language coverage</h2><p>Published phrases in the library, not live-page coverage.</p></div></div>
        ${coverage.length ? coverage.map(({ language, stats }) => `<article><div class="trn-coverage-label"><strong>${e(language.name)}</strong><span>${Number(stats.percentage)||0}% published</span></div><progress max="100" value="${Math.min(100,Math.max(0,Number(stats.percentage)||0))}" aria-label="${e(language.name)} publication progress"></progress><div class="trn-coverage-detail"><span>${Number(stats.translated)||0} translated · ${Number(stats.pending)||0} pending · ${Number(stats.total)||0} total</span><a class="trn-secondary" href="/team/translator/phrases?workspace=reviewer&amp;language=${encodeURIComponent(language.code)}&amp;status=missing">View untranslated library phrases</a></div></article>`).join('') : '<p>Language coverage is currently unavailable.</p>'}</section>`;
    const modules = [
        ['Missing translations', 'Discover missing translations, register phrases, assign tasks and verify published translations.', '/team/translator/missing-phrases?workspace=reviewer', 'Queue'],
        ['Phrase library', 'Open the translation workbench, find published phrases, and edit or publish translations.', '/team/translator/phrases?workspace=reviewer', 'Phrases'],
        ['Languages & phrases', 'Configure website languages and update published translations.', '/team/admin/translations', 'Languages'],
        ['Accounts & assignments', 'Create translator accounts, grant specific language access, and assign translation batches.', '/team/admin/translators', 'Team'],
        ['Review & publish', 'Review submitted drafts, request corrections, and approve translations for the live website.', '/team/admin/translation-review', 'Review']
    ];
    const body = `<section class="trn-welcome"><div><h2>Translation operations</h2><p>Manage the language team from your Admin session.</p></div><a class="trn-primary" href="/team/translator/phrases?workspace=reviewer">Open phrase library</a></section>
        ${coveragePanel}
        <div class="trn-admin-modules">${modules.map(([title, description, href, label]) => `<article class="trn-panel"><span class="trn-language-chip">${label}</span><h2>${title}</h2><p>${description}</p><a class="trn-primary" href="${href}">Open ${label.toLowerCase()} →</a></article>`).join('')}</div>
        <section class="trn-panel trn-admin-info"><h2>Translator sign-in</h2><p>Translators use their own credentials and can only access their assigned languages and tasks.</p><a class="trn-secondary" href="/team/translator/login">Translator login</a></section>`;
    return res.send(translatorShell({ title: 'Admin oversight', user: { name: username || 'Admin', role: 'admin' }, active: 'admin', body }));
}
