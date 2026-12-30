import { escapeHtml as e } from './html.js';

export function toolkitQuality() {
    return `<div class="trn-toolkit-quality"><strong>Placeholder and quality checks</strong>
        <p data-toolkit-check role="status">Enter source and target text to check.</p>
        <div class="trn-token-row" data-toolkit-tokens></div>
        <button type="button" class="trn-secondary" data-trim-target>Trim outer whitespace</button>
        <span data-toolkit-action role="status"></span>
    </div>`;
}

export function toolkitLookup() {
    return `<section class="trn-panel trn-toolkit-lookup">
        <header class="trn-panel-heading"><h2>Translation memory and glossary</h2></header>
        <form data-toolkit-lookup class="trn-memory-form">
            <label>Lookup type<select name="kind"><option value="memory">Translation memory</option><option value="glossary">Glossary / terms</option></select></label>
            <label>Search published translations<input type="search" name="q" minlength="2" maxlength="120" required></label>
            <button class="trn-primary" type="submit">Find matches</button>
        </form>
        <p data-toolkit-lookup-status role="status"></p><div class="trn-memory-results" data-toolkit-results></div>
    </section>`;
}

export function toolkitSuggestions() {
    return `<section class="trn-panel"><h3>Similar translations</h3>
        <p data-suggestions-status role="status"></p><div class="trn-memory-results" data-suggestions></div></section>`;
}

export function toolkitInputTools() {
    return `<details class="trn-toolkit-quality" data-input-tools><summary>Input and reading tools</summary>
        <div class="trn-token-row" aria-label="Special characters">${['—', '–', '…', '“', '”', '‘', '’', '•', '©', '°', '×', '÷', '→'].map(character =>
            `<button class="trn-token" type="button" data-insert-character="${character}">${character}</button>`).join('')}</div>
        <div class="trn-input-actions"><label class="trn-check-label" data-singlish-control hidden><input type="checkbox" data-singlish> <span>Convert Singlish words as you type</span></label>
        <button class="trn-secondary" type="button" data-voice-type hidden>Voice typing</button>
        <button class="trn-secondary" type="button" data-read-aloud hidden>Read aloud</button></div>
        <details data-sinhala-spelling hidden><summary>Sinhala spelling</summary>
            <label>Sinhala word list<input type="file" accept=".txt,.dic,text/plain" data-spelling-file></label>
            <p>Choose a UTF-8 list with one Sinhala word per line.</p>
            <button class="trn-secondary" type="button" data-check-spelling>Check spelling</button><p data-spelling-result role="status"></p>
        </details>
        <p data-input-tool-status role="status"></p>
    </details>`;
}

export function toolkitDictionary() {
    return `<details class="trn-panel phrase-history"><summary>English dictionary</summary>
        <form class="phrase-filters" data-dictionary><label>English word<input type="search" name="q" maxlength="40" required></label>
            <button class="trn-secondary" type="submit">Look up</button></form><div data-dictionary-result aria-live="polite"></div></details>`;
}

export function scratchEditor(languages, workspace) {
    const options = languages.map(item => `<option value="${e(item.code)}">${e(item.name)}</option>`).join('');
    return `<div class="trn-toolkit" data-toolkit data-workspace="${workspace}">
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
}
