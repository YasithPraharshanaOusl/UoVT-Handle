import { escapeHtml as e } from '../../../lib/html.js';
import { phraseId } from '../../../lib/phrase-library.js';
import { translatorShell } from '../../../lib/translator-layout.js';

const path = '/team/translator/messages';
const kinds = { question: 'Phrase question', work: 'Request more work', extension: 'Request more time', notice: 'Reviewer notice' };

export default async function translatorMessages(req, res) {
    const { user, store, languages } = req.translator;
    const language = languages.find(item => item.code === req.query?.language);
    const phrase = language && phraseId(req.query?.phrase);
    const source = phrase ? await store.getTranslationSource(phrase) : null;
    const tasks = await store.listTranslatorTasks(user.id);
    if (req.method === 'POST') {
        const kind = req.body?.kind;
        const body = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
        const batch = tasks.find(task => Number(task.id) === phraseId(req.body?.batch));
        if (!body || body.length > 2000 || body.includes('\u0000') || !['question', 'work', 'extension'].includes(kind)
            || (kind === 'question' && !source) || (kind === 'extension' && !batch)) {
            return res.status(400).send('Enter a message and choose a phrase or task when required.');
        }
        const sent = await store.newTranslatorMessage({ translatorId: user.id, kind, body, language: kind === 'question' ? language.code : null,
            phraseId: kind === 'question' ? phrase : null, batchId: kind === 'extension' ? Number(batch.id) : null });
        if (!sent) return res.status(409).send('The phrase or task is no longer available.');
        return res.redirect(303, path + '?sent=1');
    }
    const messages = await store.listTranslatorMessages(user.id);
    const action = source ? `${path}?language=${encodeURIComponent(language.code)}&amp;phrase=${phrase}` : path;
    const body = `${req.query?.sent ? '<p class="trn-notice is-success" role="status">Sent to your Reviewer.</p>' : ''}
        <section class="trn-panel phrase-editor"><h2>${source ? 'Ask about this phrase' : 'Send a request'}</h2>
            ${source ? `<p lang="en">${e(source)}</p>` : ''}
            <form class="trn-form" action="${action}" method="POST">
                <label>Request type<select name="kind">${source ? '<option value="question">Phrase question</option>' : ''}
                    <option value="work">Request more work</option>${tasks.length ? '<option value="extension">Request more time</option>' : ''}</select></label>
                ${tasks.length ? `<label>Task for a deadline request<select name="batch"><option value="">Choose a task</option>
                    ${tasks.map(task => `<option value="${e(task.id)}">${e(task.title)} · ${e(task.language_name)}</option>`).join('')}</select></label>` : ''}
                <label>Message<textarea name="message" maxlength="2000" rows="4" required></textarea></label>
                <button class="trn-primary" type="submit">Send to Reviewer</button>
            </form></section>
        <section class="trn-panel"><h2>Messages and notices</h2>
            ${messages.map(message => `<article class="phrase-history"><h3>${kinds[message.kind]}</h3>
                ${message.source_text || message.batch_title ? `<p>${e(message.source_text || message.batch_title)}</p>` : ''}
                <p dir="auto">${e(message.body)}</p>
                ${message.reply ? `<blockquote><strong>Reviewer reply</strong><p dir="auto">${e(message.reply)}</p></blockquote>` : message.kind === 'notice' ? '' : '<p>Waiting for Reviewer reply.</p>'}
            </article>`).join('') || '<p>No messages yet.</p>'}</section>`;
    return res.send(translatorShell({ title: 'Reviewer messages', user, active: 'messages', body }));
}
