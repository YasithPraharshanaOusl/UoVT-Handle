import { escapeHtml as e } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';

const HERE = '/team/admin/translation-review';
const idOf = value => /^\d{1,12}$/.test(String(value || '')) ? Number(value) : 0;

export default async function translationReviewPage(req, res) {
    const store = req.app.locals.portalStore;
    if (!await adminMay(req, store, 'admin.translations.review')) return res.redirect(302, '/team/admin/login');
    const actor = (await adminUsername(store)) || 'admin';
    const go = (message, error = false) => res.redirect(303, HERE + '?' + (error ? 'err' : 'ok') + '=' + encodeURIComponent(message));

    try {
        await store.initialize();
        if (req.method === 'POST') {
            const body = req.body || {};
            const id = idOf(body.id);
            const choice = String(body.decision || '');
            const note = String(body.note || '').trim().slice(0, 1000);
            if (!id || !['approve', 'request_changes'].includes(choice)) return go('Choose a valid translation review action.', true);
            if (choice === 'request_changes' && note.length < 2) return go('Add a short explanation when requesting changes.', true);
            const decision = choice === 'approve' ? 'approve' : 'changes_requested';
            const changed = await store.reviewTranslationWork({ workId: id, decision, note, reviewer: actor });
            if (!changed) return go('This translation has already changed or is no longer awaiting review.', true);
            await store.recordSecurityEvent({
                eventType: 'translation_' + (decision === 'approve' ? 'published' : 'changes_requested'),
                actor, subject: String(id),
                detail: decision === 'approve'
                    ? 'Admin approved and published a Translator-submitted phrase.'
                    : 'Admin requested changes to a Translator-submitted phrase.'
            });
            return go(decision === 'approve'
                ? 'Translation approved and published to the public site.'
                : 'Changes requested. The Translator can update and resubmit this phrase.');
        }

        const [pending, languages] = await Promise.all([
            store.listSubmittedTranslationWork(),
            store.getSiteLanguages({ includeDisabled: true })
        ]);
        const languageName = code => languages.find(row => row.code === code)?.name || code;
        const notice = req.query?.ok
            ? '<p class="admin-alert success" role="status">' + e(String(req.query.ok).slice(0, 240)) + '</p>'
            : req.query?.err ? '<p class="admin-alert error" role="alert">' + e(String(req.query.err).slice(0, 240)) + '</p>' : '';

        const cards = pending.map(item => `<article class="trn-review-card">
            <header class="trn-review-card-head"><div><span class="trn-review-kicker">${e(languageName(item.language_code))} · TASK #${Number(item.batch_id)} · PHRASE #${Number(item.phrase_id)}</span><h2>${e(item.batch_title)}</h2><p>Submitted by ${e(item.translator_name)} · @${e(item.translator_username)} · ${item.submitted_at ? e(new Date(item.submitted_at).toLocaleString('en-GB')) : 'Submission date unavailable'}</p></div><span class="trn-status is-pending">Awaiting review</span></header>
            <section class="trn-review-comparison">
                <div><span>ENGLISH SOURCE</span><p>${e(item.source_text)}</p></div>
                <div><span>CURRENTLY PUBLISHED</span><p>${item.published_text ? e(item.published_text) : '<em>No approved translation yet.</em>'}</p></div>
                <div class="is-submitted"><span>SUBMITTED TRANSLATION · ${e(languageName(item.language_code))}</span><p>${e(item.draft_text)}</p></div>
            </section>
            <form method="POST" action="${HERE}" class="trn-review-decision"><input type="hidden" name="id" value="${Number(item.id)}">
                <label>Review feedback <small>Required when requesting changes</small><textarea name="note" maxlength="1000" rows="2" placeholder="Explain what should be corrected or improved"></textarea></label>
                <div><button class="admin-button" type="submit" name="decision" value="approve">Approve &amp; publish</button><button class="admin-secondary-button" type="submit" name="decision" value="request_changes">Request changes</button></div>
            </form>
        </article>`).join('');

        const body = `<!doctype html><html lang="en"><head>${adminHead('Translation review')}<link href="/css/management-workspace.css" rel="stylesheet"><link href="/css/translator-workspace.css" rel="stylesheet"><link href="/css/translator-admin.css" rel="stylesheet"></head><body>
            ${adminTopbar('translation-review')}
            <main id="admin-main" tabindex="-1" class="admin-container mgmt-page trn-review-page">
                <header class="mgmt-page-head"><div><p class="mgmt-eyebrow">TRANSLATION QUALITY CONTROL</p><h1>Translation review</h1><p>Compare the English source, currently published wording and submitted draft. Only approval updates the public website.</p></div><span class="trn-count">${pending.length} waiting</span></header>
                ${notice}
                <section class="trn-review-guidance"><strong>Review before publishing</strong><p>Each phrase is reviewed independently. Approving publishes that phrase and preserves other language values. Requesting changes keeps the current public translation untouched and returns the draft to its assigned Translator.</p></section>
                <div class="trn-review-list">${cards || '<section class="mw-content-card trn-review-empty"><span>✓</span><h2>No translations waiting</h2><p>Submitted translation phrases will appear here for Admin review.</p></section>'}</div>
            </main>
            </body></html>`;
        return res.send(body);
    } catch (error) {
        console.error('Translation review page failed:', error);
        return res.status(503).send(adminErrorPage({ active: 'translation-review', requestId: req.id, message: 'Translation submissions are unavailable right now.' }));
    }
}
