import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { escapeHtml as e } from '../../../lib/html.js';
import { phraseId } from '../../../lib/phrase-library.js';

const path = '/team/admin/translator-messages';
const kinds = { question: 'Phrase question', work: 'More work', extension: 'Deadline extension', notice: 'Reviewer notice' };

export default async function adminTranslatorMessages(req, res) {
    const { portalStore: store, security } = req.app.locals;
    if (!await adminMay(req, store, 'admin.translations.review')) return res.redirect(303, '/team/admin/login');
    res.set('Cache-Control', 'no-store');
    const scope = 'translation-messages:' + await adminUsername(store);
    try {
        if (req.method === 'POST') {
            if (!security.verifyCsrfToken(String(req.body?._csrf || ''), scope)) return res.status(403).send('Refresh the page and try again.');
            const body = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
            if (!body || body.length > 2000 || body.includes('\u0000')) return res.status(400).send('Enter a message of up to 2,000 characters.');
            if (req.body?.action === 'notice') await store.postTranslatorNotice(body);
            else if (req.body?.action === 'reply' && phraseId(req.body?.id)) {
                if (!await store.replyToTranslatorMessage(phraseId(req.body.id), body)) return res.status(409).send('This message was already answered or removed.');
            } else return res.status(400).send('Choose a valid message action.');
            return res.redirect(303, path);
        }
        if (!['GET', 'HEAD'].includes(req.method)) return res.status(405).send('Method not allowed.');
        const messages = await store.listTranslatorMessages();
        const csrf = `<input type="hidden" name="_csrf" value="${e(security.createCsrfToken(scope))}">`;
        return res.send(`<!doctype html><html lang="en" translate="no"><head><link href="/css/translator-workspace.css" rel="stylesheet">${adminHead('Reviewer messages')}</head><body>
            ${adminTopbar('translation-review')}<main id="admin-main" tabindex="-1" class="admin-container"><h1>Reviewer messages</h1>
            <p><a href="/team/admin/translation-review">Translation review</a></p>
            <section class="trn-panel"><h2>Post a notice to all translators</h2>
                <form class="trn-form" method="POST" action="${path}">${csrf}
                    <label>Notice<textarea name="message" rows="3" maxlength="2000" required></textarea></label>
                    <button class="admin-button" type="submit" name="action" value="notice">Post notice</button></form></section>
            ${messages.map(message => `<article class="trn-panel phrase-history"><h2>${kinds[message.kind]}${message.display_name ? ` · ${e(message.display_name)}` : ''}</h2>
                ${message.source_text || message.batch_title ? `<p>${e(message.source_text || message.batch_title)}</p>` : ''}<p dir="auto">${e(message.body)}</p>
                ${message.reply ? `<blockquote><strong>Reviewer reply</strong><p dir="auto">${e(message.reply)}</p></blockquote>`
                    : message.kind === 'notice' ? '' : `<form class="trn-form" method="POST" action="${path}">${csrf}
                        <input type="hidden" name="id" value="${e(message.id)}"><label>Reply<textarea name="message" rows="3" maxlength="2000" required></textarea></label>
                        <button class="admin-button" type="submit" name="action" value="reply">Send reply</button></form>`}
                </article>`).join('') || '<p>No messages yet.</p>'}</main></body></html>`);
    } catch (error) {
        console.error('Translator messages failed:', error);
        if (!res.headersSent) return res.status(503).send(adminErrorPage({ active: 'translation-review', requestId: req.id, message: 'Reviewer messages are temporarily unavailable.' }));
    }
}
