import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';

export default async function translatorToolkit(req, res) {
    const { user, languages = [] } = req.translator;
    const options = languages.map(item => `<option value="${e(item.code)}">${e(item.name)}</option>`).join('');
    const body = `<section class="trn-page-intro"><div><h2>Language tools</h2><p>Prepare text, check placeholders and find approved translations in your assigned languages. This scratch editor is local to the current page; nothing is submitted or published.</p></div><a class="trn-secondary" href="/team/translator/tasks">Open assigned tasks →</a></section>
        <div class="trn-toolkit" data-toolkit>
            <section class="trn-panel trn-toolkit-editor"><header class="trn-panel-heading"><div><h2>Scratch editor</h2><p>Compare source and target side by side.</p></div><label class="trn-toolkit-language">Target language<select data-toolkit-language>${options}</select></label></header>
                <div class="trn-editor-columns">
                    <section class="trn-source-editor"><label class="trn-column-label" for="toolkit-source">English source</label><textarea id="toolkit-source" data-toolkit-source rows="8" maxlength="4000" lang="en" placeholder="Paste English source text…"></textarea><p data-source-count class="trn-muted">0 characters</p><button type="button" class="trn-secondary" data-copy="source">Copy source</button></section>
                    <section class="trn-target-editor"><label class="trn-column-label" for="toolkit-target">Target translation</label><textarea id="toolkit-target" data-toolkit-target rows="8" maxlength="4000" dir="auto" lang="${e(languages[0]?.code || 'en')}" placeholder="Write or paste your translation…"></textarea><p data-target-count class="trn-muted">0 characters</p><button type="button" class="trn-secondary" data-copy="target">Copy translation</button></section>
                </div>
                <div class="trn-toolkit-quality"><strong>Placeholder &amp; quality check</strong><p data-toolkit-check role="status">Enter source and target text to check.</p><div class="trn-token-row" data-toolkit-tokens></div><button type="button" class="trn-secondary" data-trim-target>Trim outer whitespace</button><span data-toolkit-action role="status"></span></div>
            </section>
            <section class="trn-panel trn-toolkit-lookup"><header class="trn-panel-heading"><div><h2>Translation memory &amp; glossary</h2><p>Find previously published phrases or approved terminology. Your drafts are never included.</p></div></header>
                <form data-toolkit-lookup class="trn-memory-form"><label>Lookup type<select name="kind"><option value="memory">Translation memory</option><option value="glossary">Glossary / terms</option></select></label><label>Find approved translations<input type="search" name="q" minlength="2" maxlength="120" required placeholder="Search in English or your selected language"></label><button class="trn-primary" type="submit">Find matches</button></form>
                <p data-toolkit-lookup-status role="status">Choose a language and search.</p><div class="trn-memory-results" data-toolkit-results></div><noscript><p>Enable JavaScript to use the scratch editor checks and lookup tools.</p></noscript>
            </section>
        </div>`;
    res.send(translatorShell({ title:'Language toolkit', user, active:'toolkit', body, csrfToken:req.translator.csrfToken, scripts:['/js/translator-toolkit.js'] }));
}
