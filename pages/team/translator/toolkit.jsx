import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';
import { toolkitDictionary, toolkitInputTools, toolkitLookup, toolkitQuality } from '../../../lib/translator-toolkit-view.js';

export default async function translatorToolkit(req, res) {
    const { user, languages = [] } = req.translator;
    const options = languages.map(item => `<option value="${e(item.code)}">${e(item.name)}</option>`).join('');
    const workspace = user.role === 'admin' ? 'reviewer' : '';
    const body = `<section class="trn-page-intro"><div><h2>Language tools</h2><p>Prepare text, check placeholders and search published translations.</p></div><a class="trn-secondary" href="/team/translator/phrases${workspace ? '?workspace=reviewer' : ''}">Open phrase library →</a></section>
        <div class="trn-toolkit" data-toolkit data-workspace="${workspace}">
            <section class="trn-panel trn-toolkit-editor"><header class="trn-panel-heading"><div><h2>Scratch editor</h2><p>Compare source and target side by side.</p></div><label class="trn-toolkit-language">Target language<select data-toolkit-language>${options}</select></label></header>
                <div class="trn-editor-columns">
                    <section class="trn-source-editor"><label class="trn-column-label" for="toolkit-source">English source</label><textarea id="toolkit-source" data-toolkit-source rows="8" maxlength="4000" lang="en" placeholder="Paste English source text…"></textarea><p data-source-count class="trn-muted">0 characters</p><button type="button" class="trn-secondary" data-copy="source">Copy source</button></section>
                    <section class="trn-target-editor"><label class="trn-column-label" for="toolkit-target">Target translation</label><textarea id="toolkit-target" data-toolkit-target rows="8" maxlength="4000" dir="auto" lang="${e(languages[0]?.code || 'en')}" placeholder="Write or paste your translation…"></textarea><p data-target-count class="trn-muted">0 characters</p><button type="button" class="trn-secondary" data-copy="target">Copy translation</button></section>
                </div>
                ${toolkitQuality()}
                ${toolkitInputTools()}
            </section>
            ${toolkitLookup()}
            ${toolkitDictionary()}
        </div>`;
    res.send(translatorShell({ title:'Language toolkit', user, active:'toolkit', body, csrfToken:req.translator.csrfToken, scripts:['/js/translator-toolkit.js', '/js/translator-input-tools.js'] }));
}
