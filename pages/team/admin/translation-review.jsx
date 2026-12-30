import { escapeHtml as e } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';

const HERE = '/team/admin/translation-review';
const idOf = value => /^\d{1,12}$/.test(String(value || '')) ? Number(value) : 0;

export default async function translationReviewPage(req, res) {
    const store = req.app.locals.portalStore;
    if (!await adminMay(req, store, 'admin.translations.review')) return res.redirect(302, '/team/admin/login');
    const actor = (await adminUsername(store)) || 'admin';
    const security = req.app.locals.security;
    const csrfScope = 'translation-review:' + actor;
    const csrfToken = security.createCsrfToken(csrfScope);
    res.set('Cache-Control', 'no-store');
    const view = ["published","changes_requested","history"].includes(req.query?.view) ? req.query.view : "submitted";
    const q = typeof req.query?.q === 'string' ? req.query.q.replace(/[\u0000-\u001f]/g,'').trim().slice(0,150) : '';
    const language = typeof req.query?.language === 'string' && /^[a-zA-Z0-9-]{1,20}$/.test(req.query.language) ? req.query.language : '';
    const page = /^[1-9]\d{0,5}$/.test(String(req.query?.page)) ? Number(req.query.page) : 1;
    const size = 20;
    const url = (index, extra = {}) => HERE + '?' + new URLSearchParams({view, language, q, page:index, ...extra});
    const go = (message, error = false) => res.redirect(303, url(page, { [error ? 'err' : 'ok']:message }));

    try {
        await store.initialize();
        if (req.method === 'POST') {
            const body = req.body || {};
            if (!security.verifyCsrfToken(String(body._csrf || ''), csrfScope)) return res.status(403).send('Review form expired. Refresh and try again.');
            const id = idOf(body.id);
            const choice = String(body.decision || '');
            const note = typeof body.note === 'string' ? body.note.trim() : '';
            const excerpt = typeof body.excerpt === 'string' ? body.excerpt : '';
            const revision = /^\d{1,10}$/.test(String(body.revision ?? '')) ? Number(body.revision) : -1;
            if (revision < 0 || note.length > 1000 || excerpt.length > 240) return go('Review details are invalid. Refresh the page and try again.', true);
            if (!id || !['approve', 'request_changes'].includes(choice)) return go('Choose a valid translation review action.', true);
            if (choice === 'request_changes' && note.length < 2) return go('Add a short explanation when requesting changes.', true);
            const decision = choice === 'approve' ? 'approve' : 'changes_requested';
            if (decision === 'approve' && typeof body.translation !== 'string') return go('Enter the translation to publish.', true);
            let changed;
            try {
                changed = await store.reviewTranslationWork({ workId: id, decision, note, excerpt,
                    translation: decision === 'approve' ? body.translation : undefined,
                    ...(typeof body.publishedText === 'string' ? { expectedPublished: body.publishedText } : {}),
                    expectedRevision: revision, reviewer: actor });
            } catch (error) {
                if (error instanceof TypeError) return go(error.message, true);
                throw error;
            }
            if (!changed) return go('This translation has already changed or is no longer awaiting review.', true);
            await store.recordSecurityEvent({
                eventType: 'translation_' + (decision === 'approve' ? 'published' : 'changes_requested'),
                actor, subject: String(id),
                detail: decision === 'approve'
                    ? 'Admin approved and published a reviewed Translator phrase (including any edits).'
                    : 'Admin requested changes to a Translator-submitted phrase.'
            });
            return go(decision === 'approve'
                ? 'Translation approved and published to the public site.'
                : 'Changes requested. The Translator can update and resubmit this phrase.');
        }

        const [rows, languages] = await Promise.all([
            store.listSubmittedTranslationWork({status:view, q, language, limit:size+1, offset:(page-1)*size}),
            store.getSiteLanguages({ includeDisabled: true })
        ]);
        const pending = rows.slice(0, size);
        if (page > 1 && !pending.length && req.query?.ok && !req.query?.back) {
            return res.redirect(303, url(page - 1, {back:'1',ok:String(req.query.ok).slice(0,240)}));
        }
        const navigation = label => page > 1 || rows.length > size ? `<nav class="review-paging" aria-label="${label}">
            ${page > 1 ? `<a class="admin-secondary-button" href="${e(url(page-1))}">Previous</a>` : ''}
            <span>Page ${page}</span>
            ${rows.length > size ? `<a class="admin-secondary-button" href="${e(url(page+1))}">Next</a>` : ''}
        </nav>` : '';
        const languageName = code => languages.find(row => row.code === code)?.name || code;
        const notice = req.query?.ok
            ? '<p class="admin-alert success" role="status">' + e(String(req.query.ok).slice(0, 240)) + '</p>'
            : req.query?.err ? '<p class="admin-alert error" role="alert">' + e(String(req.query.err).slice(0, 240)) + '</p>' : '';

        const cards = pending.map(item => view !== "submitted" ? `<article class="trn-review-card" data-p2-filter-row="${e(item.language_code)}"><h2>${e(item.batch_title)}</h2><p>${e(languageName(item.language_code))} · ${e(item.status === "published" ? "Approved" : "Returned")}</p><dl><dt>English source</dt><dd>${e(item.source_text)}</dd><dt>Current publication</dt><dd>${e(item.published_text || "Not published")}</dd><dt>Latest draft</dt><dd>${e(item.draft_text)}</dd><dt>Latest review feedback</dt><dd>${e(item.review_note || "No feedback")}</dd><dt>Reviewed by</dt><dd>${e(item.reviewed_by || "—")}</dd></dl></article>` : `<article class="trn-review-card" data-p2-filter-row="${e(item.language_code)}">
            <header class="trn-review-card-head"><div><span class="trn-review-kicker">${e(languageName(item.language_code))} · TASK #${Number(item.batch_id)} · PHRASE #${Number(item.phrase_id)}</span><h2>${e(item.batch_title)}</h2><p>Submitted by ${e(item.translator_name)} · @${e(item.translator_username)} · ${item.submitted_at ? e(new Date(item.submitted_at).toLocaleString('en-GB')) : 'Submission date unavailable'}</p></div><span class="trn-status is-pending">Awaiting review</span></header>
            <section class="trn-review-comparison">
                <div><span>ENGLISH SOURCE</span><p>${e(item.source_text)}</p></div>
                <div><span>CURRENTLY PUBLISHED</span><p dir="auto" lang="${e(item.language_code)}">${item.published_text ? e(item.published_text) : '<em>No approved translation yet.</em>'}</p></div>
                <div class="is-submitted"><span>SUBMITTED TRANSLATION · ${e(languageName(item.language_code))}</span><textarea readonly rows="3" data-review-original aria-label="Original submitted translation" lang="${e(item.language_code)}" dir="auto">${e(item.draft_text)}</textarea><button class="trn-secondary" type="button" data-highlight-selection hidden>Flag selected text</button><p data-highlight-status role="status">Select a section of the submitted text to flag it, or enter the excerpt below.</p></div>
            </section>
            <form method="POST" action="${e(url(page))}" class="trn-review-decision"><input type="hidden" name="id" value="${Number(item.id)}"><input type="hidden" name="revision" value="${Number(item.revision_no)}"><input type="hidden" name="_csrf" value="${e(csrfToken)}">
                <input type="hidden" name="publishedText" value="${e(item.published_text || '')}">
                <label>Final translation <small>Edit this text before approving. Requesting changes will keep the original submission unchanged.</small><textarea name="translation" maxlength="4000" rows="3" lang="${e(item.language_code)}" dir="auto">${e(item.draft_text)}</textarea></label>
                <label>Highlighted excerpt <small>Optional for corrections; select or paste the exact wording (up to 240 characters).</small><textarea name="excerpt" maxlength="240" rows="2" dir="auto"></textarea></label>
                <label>Review feedback <small>Required when requesting changes</small><textarea name="note" maxlength="1000" rows="3" placeholder="Explain what should be corrected or improved"></textarea></label>
                <div><button class="admin-button" type="submit" name="decision" value="approve">Approve edited translation &amp; publish</button><button class="admin-secondary-button" type="submit" name="decision" value="request_changes">Return with feedback</button></div>
            </form>
        </article>`).join('');

        const body = `<!doctype html><html lang="en"><head>${adminHead('Translation review')}<link href="/css/management-workspace.css" rel="stylesheet"><link href="/css/translator-workspace.css" rel="stylesheet"><link href="/css/translator-admin.css" rel="stylesheet"></head><body>
            ${adminTopbar('translation-review')}
            <main id="admin-main" tabindex="-1" class="admin-container mgmt-page trn-review-page">
                <header class="mgmt-page-head"><div><p class="mgmt-eyebrow">TRANSLATION QUALITY CONTROL</p><h1>Translation review</h1><p>Compare each draft with its source before publishing.</p></div><span class="trn-count">${pending.length} on this page</span><a class="trn-secondary" href="/team/translator/admin">Translator workspace</a><a class="trn-secondary" href="/team/admin/translator-messages">Reviewer messages</a></header>
                ${notice}
                ${view === "submitted" && pending.length ? `<section class="trn-review-guidance"><strong>Review before publishing</strong><p>Approval makes the final text live. Return with feedback sends a private correction to the translator.</p></section>` : ''}
                <nav class="am-chips" aria-label="Review state">${[["submitted","Pending"],["published","Approved"],["changes_requested","Returned"],["history","Review history"]].map(([key,label])=>`<a class="am-chip-link" href="${e(url(1,{view:key}))}"${view===key?' aria-current="true"':""}>${label}</a>`).join("")}</nav>
                <section aria-label="Translation reviews">
                    <form method="GET" action="${HERE}" class="review-filter">
                        <input type="hidden" name="view" value="${view}">
                        <label>Search all results<input type="search" name="q" value="${e(q)}" maxlength="150" placeholder="Phrase, translation, task or translator"></label>
                        <label>Language<select name="language"><option value="">All languages</option>
                            ${languages.filter(row => row.code !== 'en').map(row => `<option value="${e(row.code)}"${language === row.code ? ' selected' : ''}>${e(row.name)}</option>`).join('')}
                        </select></label>
                        <button class="admin-secondary-button" type="submit">Search</button>
                        ${q || language || page > 1 ? `<a href="${HERE}?view=${view}">Clear</a>` : ''}
                    </form>
                    ${navigation('Review pages')}
                    <div class="trn-review-list">${cards}</div>
                    ${pending.length ? navigation('More review pages') : `<p class="am-empty">${q || language || page > 1 ? 'No matching reviews on this page.' : view === 'submitted' ? 'No drafts waiting for review.' : 'No reviewed translations in this view.'}</p>`}
                </section>
            </main>
            <script src="/js/translator-review.js" defer></script></body></html>`;
        return res.send(body);
    } catch (error) {
        console.error('Translation review page failed:', error);
        return res.status(503).send(adminErrorPage({ active: 'translation-review', requestId: req.id, message: 'Translation submissions are unavailable right now.' }));
    }
}
