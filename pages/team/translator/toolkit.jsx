import { translatorShell } from '../../../lib/translator-layout.js';
import { scratchEditor } from '../../../lib/translator-toolkit-view.js';

export default async function translatorToolkit(req, res) {
    const { user, languages = [] } = req.translator;
    const workspace = user.role === 'admin' ? 'reviewer' : '';
    const body = `<section class="trn-page-intro"><p>Prepare text, check placeholders and search published translations.</p><a class="trn-secondary" href="/team/translator/phrases${workspace ? '?workspace=reviewer' : ''}">Open phrase library →</a></section>
        ${scratchEditor(languages, workspace)}`;
    res.send(translatorShell({ title:'Language toolkit', user, active:'toolkit', body, csrfToken:req.translator.csrfToken, scripts:['/js/translator-toolkit.js', '/js/translator-input-tools.js'] }));
}
