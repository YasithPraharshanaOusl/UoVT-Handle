import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';
import { applyQueueAction } from '../../../lib/missing-phrases.js';
import { PHRASE_MANIFEST } from '../../../lib/phrase-manifest.js';

const path = '/team/translator/missing-phrases';
const labels = { new: 'Not registered', untranslated: 'Needs translation', assigned: 'Assigned', draft: 'Draft', review: 'Awaiting review', returned: 'Returned', verified: 'Verified', translated: 'Published', template: 'Covered by template', invalid: 'Broken translation', ignored: 'Ignored' };
const one = v => typeof v === 'string' ? v.trim().slice(0, 200) : '';

export default async function missingPhrases(req, res) {
    const { store, user, languages, csrfToken } = req.translator;
    const manage = user.role === 'admin';
    if (store.missingPhraseQueueSupported?.() === false) return res.status(503).send('Missing translations is available on PostgreSQL only.');
    if (req.query?.language && !languages.some(l => l.code === req.query.language)) return res.status(403).send('This language is not assigned to you.');
    const language = (languages.find(l => l.code === req.query?.language && l.code !== 'en') || languages.find(l => l.code !== 'en'))?.code;
    if (!language) return res.status(403).send('No target language is available.');
    const q = one(req.query?.q), status = Object.hasOwn(labels, one(req.query?.status)) ? one(req.query.status) : '';
    const base = `${path}?language=${encodeURIComponent(language)}${manage ? '&workspace=reviewer' : ''}`;
    const type = ['static', 'dynamic'].includes(req.query?.type) ? req.query.type : '';
    const priority = ['high', 'normal'].includes(req.query?.priority) ? req.query.priority : '';
    const here = `${base}&q=${encodeURIComponent(q)}&status=${status}&type=${type}&priority=${priority}`;
    if (req.method === 'POST') {
        try {
            const result = await applyQueueAction(store, user, req.body, PHRASE_MANIFEST, language);
            if (result.code) return res.status(result.code).send(result.message);
            return res.redirect(303, here + '&notice=' + encodeURIComponent(result.message));
        } catch (error) {
            console.error('Missing phrase queue action:', error.code || 'unknown');
            return res.status(503).send('The missing translation queue is temporarily unavailable. Reload the page to check current state before retrying.');
        }
    }
    let data;
    try { data = await store.listMissingPhrases(language, { status, q, type, priority, page: Number(req.query?.page) }); } catch (error) {
        console.error('Missing phrase queue:', error);
        return res.status(503).send('The queue is unavailable. Run supabase/migrations/missing_phrases.sql (PostgreSQL only), then reload.');
    }
    const filtered = here;
    const count = id => Number(data.counts[id] || 0);
    const total = Object.values(data.counts).reduce((sum, value) => sum + Number(value), 0);
    const stats = [
        ['All discovered', total, ''],
        ['Needs attention', count('new') + count('untranslated') + count('invalid'), null],
        ['Awaiting review', count('review'), 'review'],
        ['Published', count('translated') + count('verified') + count('template'), null]
    ].map(([label, value, filter]) => filter === null
        ? `<article class="mq-metric"><span>${label}</span><strong>${value}</strong></article>`
        : `<a class="mq-metric" href="${e(base)}&status=${filter}"${status === filter ? ' aria-current="true"' : ''}><span>${label}</span><strong>${value}</strong></a>`).join('');
    const emptyMessage = total === 0
        ? (manage ? 'No discovered phrases yet. Import the latest source scan to populate this queue.' : 'No discovered phrases yet. A reviewer can import the latest source scan.')
        : 'No phrases match the selected filters.';
    const editor = id => `/team/translator/phrases?language=${encodeURIComponent(language)}&phrase=${encodeURIComponent(id)}${manage ? '&workspace=reviewer' : ''}`;
    if (req.headers?.['x-phrase-queue'] === '1') {
        res.set('Cache-Control', 'private, no-store');
        return res.json({
            owner: (manage ? 'reviewer:' : 'translator:') + user.username, language,
            page: data.page, pages: data.pages, total: data.total, emptyMessage,
            items: data.items.map(i => ({
                source: i.source_text, status: labels[i.status], phrase: i.phrase_id || null
            }))
        });
    }
    const translators = manage ? (await store.listTranslators()).filter(t => t.status === 'active' && t.languages?.some(l => l.language_code === language)) : [];
    const work = i => !i.batch_id ? '' : manage && i.status === 'review' ? '<a href="/team/admin/translation-review">Review</a>'
        : String(i.translator_id) === String(user.id) ? `<a href="/team/translator/tasks/${encodeURIComponent(i.batch_id)}">Open task</a>` : '';
    const rows = data.items.map(i => {
        const file = String(i.location || '');
        const seen = i.last_seen ? new Date(i.last_seen).toLocaleDateString('en-GB', { timeZone: 'Asia/Colombo' }) : '—';
        return `<tr>
            <td class="mq-check">${manage ? `<input type="checkbox" name="key" value="${e(i.key_hash)}" aria-label="Select ${e(i.source_text)}">` : ''}</td>
            <td class="mq-phrase" data-no-translate><strong>${e(i.source_text)}</strong><small>${i.template_key ? 'Dynamic' : 'Static'} · ${e(file)}</small></td>
            <td><span class="mq-status mq-status--${e(i.status)}">${e(labels[i.status] || 'Unknown')}</span>${i.ignore_reason ? '<small class="mq-subtext">' + e(i.ignore_reason) + '</small>' : ''}</td>
            <td class="mq-seen"><strong>${Number(i.occurrences)}${Number(i.occurrences) >= 3 ? ' · High' : ''}</strong><small>${e(seen)}</small></td>
            <td><div class="mq-row-actions">${i.phrase_id ? `<a href="${e(editor(i.phrase_id))}">${i.status === 'template' ? 'View template' : ['translated', 'verified'].includes(i.status) ? 'View phrase' : 'Translate'}</a>` : '<span class="mq-subtext">Register first</span>'}${work(i)}</div></td>
        </tr>`;
    }).join('');
    const link = (n, text) => `<a class="trn-secondary" href="${e(filtered)}&page=${n}">${text}</a>`;
    const select = (name, current, options) => `<label>${name}<select name="${name.toLowerCase()}"><option value="">All</option>${options.map(([value, label]) => `<option value="${e(value)}"${value === current ? ' selected' : ''}>${e(label)}</option>`).join('')}</select></label>`;
    res.send(translatorShell({ title: 'Missing translations', active: 'missing-phrases', user, csrfToken, styles: ['/css/missing-phrases.css'], scripts: ['/js/missing-phrases.js'], body: `
<section class="mq-workspace">
    ${one(req.query?.notice) ? `<p class="trn-notice is-success" role="status">${e(one(req.query.notice))}</p>` : ''}
    <div class="mq-intro"><p>Discover untranslated interface phrases, assign work and verify published translations. Source scan counts do not measure live website coverage.</p>
    ${manage ? `<form method="POST" action="${e(filtered)}"><button class="trn-primary" name="action" value="import">Import latest scan</button></form>` : ''}</div>
    <div class="mq-metrics" aria-label="Queue summary">${stats}</div>
    <section class="mq-panel" aria-label="Missing phrase filters">
        <form method="GET" action="${path}" class="trn-form mq-filters">
            ${manage ? '<input type="hidden" name="workspace" value="reviewer">' : ''}
            <label class="mq-search">Search phrase or file<input name="q" type="search" value="${e(q)}" placeholder="Search English text or source…" maxlength="200"></label>
            <label>Language<select name="language">${languages.filter(l => l.code !== 'en').map(l => `<option value="${e(l.code)}"${l.code === language ? ' selected' : ''}>${e(l.name || l.code)}</option>`).join('')}</select></label>
            ${select('Status', status, Object.entries(labels))}
            ${select('Type', type, [['static','Static'],['dynamic','Dynamic']])}
            ${select('Priority', priority, [['high','High'],['normal','Normal']])}
            <div class="mq-filter-actions"><button class="trn-primary" type="submit">Filter</button><a class="trn-secondary" href="${e(base)}">Reset</a></div>
        </form>
    </section>
    <section class="mq-panel mq-results" aria-label="Discovered phrases">
        <form method="POST" action="${e(filtered)}" class="trn-form" data-bulk>
            <div class="mq-results-heading"><h2>Discovered phrases <span>${data.total}</span></h2>${manage ? '<strong data-count aria-live="polite">0 selected</strong>' : ''}</div>
            ${manage ? `<div class="mq-actions">
                <label>Bulk action<select name="action" data-action required><option value="">Choose action</option><option value="add">Add to library</option><option value="assign">Assign as task</option><option value="verify">Mark verified</option><option value="ignore">Ignore</option><option value="reopen">Reopen</option></select></label>
                <label data-field="assign">Translator<select name="translator"><option value="">Choose translator</option>${translators.map(t => `<option value="${Number(t.id)}">${e(t.display_name || t.displayName || t.username)}</option>`).join('')}</select></label>
                <label data-field="ignore">Reason (to ignore)<input name="reason" maxlength="200"></label>
                <button class="trn-primary" type="submit" data-apply>Apply to selected</button>
            </div>` : ''}
            <div class="mq-scroll" tabindex="0" role="region" aria-label="Phrase results table">
                <table class="mq-table"><thead><tr><th scope="col" class="mq-check">${manage ? '<input type="checkbox" data-all aria-label="Select all on this page">' : ''}</th><th scope="col">English phrase / source</th><th scope="col">Status</th><th scope="col">Seen</th><th scope="col">Actions</th></tr></thead>
                <tbody>${rows || '<tr><td colspan="5" class="mq-empty">' + e(emptyMessage) + '</td></tr>'}</tbody></table>
            </div>
            <nav class="mq-pagination" aria-label="Phrase result pages"><span>Page ${data.page} of ${data.pages} · ${data.total} results</span><div>${data.page > 1 ? link(data.page - 1, 'Previous') : ''}${data.page < data.pages ? link(data.page + 1, 'Next') : ''}</div></nav>
        </form>
    </section>
</section>` }));
}
