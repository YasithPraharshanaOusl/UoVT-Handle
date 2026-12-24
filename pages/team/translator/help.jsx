import { translatorShell } from '../../../lib/translator-layout.js';

export default function translatorHelp(req, res) {
    const { user } = req.translator;
    const body = `<section class="trn-panel"><h2>Translate a phrase</h2><ol>
        <li>Open the <a href="/team/translator/phrases">Phrase library</a> and choose a language and phrase.</li>
        <li>Preserve the placeholders in the English source. Use the glossary and translation memory to check wording.</li>
        <li>Save your draft, then submit it for review. While a phrase is under review, the submitted draft is read-only.</li>
        <li>When a Reviewer requests a change, open your <a href="/team/translator/corrections">Correction inbox</a>. Revise the flagged phrase, save and resubmit it.</li>
        </ol><h2>Assigned tasks</h2><p>Open <a href="/team/translator/tasks">Translation tasks</a> to check deadlines and work through a batch.</p>
        <h2>Recover a draft</h2><p>Return to the same phrase, language and account. If your browser saved an unsent copy, choose Restore browser copy and compare it with the current saved text.</p>
        <h2>Ask about wording</h2><p>Use Ask Reviewer from the phrase editor. Replies and notices appear under <a href="/team/translator/messages">Reviewer messages</a>.</p>
    </section>`;
    return res.send(translatorShell({ title: 'Help', user, active: 'help', body }));
}
