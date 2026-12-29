export function toolkitQuality() {
    return `<div class="trn-toolkit-quality"><strong>Placeholder and quality checks</strong>
        <p data-toolkit-check role="status">Enter source and target text to check.</p>
        <div class="trn-token-row" data-toolkit-tokens></div>
        <button type="button" class="trn-secondary" data-trim-target>Trim outer whitespace</button>
        <span data-toolkit-action role="status"></span>
    </div>`;
}

export function toolkitLookup({ suggestions = false } = {}) {
    return `<section class="trn-panel trn-toolkit-lookup">
        <header class="trn-panel-heading"><h2>Translation memory and glossary</h2></header>
        <form data-toolkit-lookup class="trn-memory-form">
            <label>Lookup type<select name="kind"><option value="memory">Translation memory</option><option value="glossary">Glossary / terms</option></select></label>
            <label>Search published translations<input type="search" name="q" minlength="2" maxlength="120" required></label>
            <button class="trn-primary" type="submit">Find matches</button>
        </form>
        <p data-toolkit-lookup-status role="status"></p><div class="trn-memory-results" data-toolkit-results></div>
        ${suggestions ? '<h3>Similar translations</h3><p data-suggestions-status role="status"></p><div class="trn-memory-results" data-suggestions></div><p data-consistency role="status"></p><p data-glossary-warning role="status"></p>' : ''}
    </section>`;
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
