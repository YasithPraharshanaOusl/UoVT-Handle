import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { translatorShell } from '../../../lib/translator-layout.js';

export default async function translatorAdmin(req, res) {
    const store = req.app.locals.portalStore;
    if (!await adminMay(req, store, 'admin.translator.manage')) return res.redirect(303, '/team/admin/login');
    const username = await adminUsername(store);
    const modules = [
        ['Languages & phrases', 'Configure website languages, manage English source phrases, and edit existing translations.', '/team/admin/translator', 'Languages'],
        ['Accounts & assignments', 'Create translator accounts, grant specific language access, and assign translation batches.', '/team/admin/translators', 'Team'],
        ['Review & publish', 'Review submitted drafts, request corrections, and approve translations for the live website.', '/team/admin/translation-review', 'Review']
    ];
    const body = `<section class="trn-welcome"><div><h2>Translation operations</h2><p>Manage the language team from your Admin session. No translator password is required.</p></div><a class="trn-secondary" href="/team/admin/dashboard">Admin dashboard</a></section>
        <div class="trn-admin-modules">${modules.map(([title, description, href, label]) => `<article class="trn-panel"><span class="trn-language-chip">${label}</span><h2>${title}</h2><p>${description}</p><a class="trn-primary" href="${href}">Open ${label.toLowerCase()} →</a></article>`).join('')}</div>
        <section class="trn-panel trn-admin-info"><h2>Translator sign-in</h2><p>Translators use their own credentials and can only access their assigned languages and tasks.</p><a class="trn-secondary" href="/team/translator/login">Translator login</a></section>`;
    return res.send(translatorShell({ title: 'Admin oversight', user: { name: username || 'Admin', role: 'admin' }, active: 'admin', body }));
}
