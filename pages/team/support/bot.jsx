// /team/support/bot — chat settings, bot answers (the knowledge base) and saved replies.
//   POST /bot/settings               chat on/off, bot on/off, greeting
//   POST /bot/kb                     add or edit a bot answer      POST /bot/kb/<id>/delete
//   POST /bot/canned                 add or edit a saved reply     POST /bot/canned/<id>/delete
//   GET  /bot?try=...                shows what the bot would answer (nothing is sent or counted)
import { Page, Eyebrow, Flash, ActionForm, back, parseRest, toInt, e } from '../../../component/team-ui.js';
import { can } from '../../../lib/permissions.js';
import { planBotReply, normalizeText } from '../../../lib/support-chat-rules.js';
import { remainingText } from '../../../lib/support-chat-pause.js';

const HERE = '/team/support/bot';

export default async function (req, res) {
    const { staff, support, store } = req.team;
    const { id, words } = parseRest(req.team.rest);
    const [section, verb] = words;

    if (req.method === 'POST') {
        const b = req.body || {};
        if (section === 'settings') {
            if (!req.team.allow(res, 'support.bot.configure')) return; // global switch: admins only
            const before = await support.getSettings();
            // The form shows one of: on / off / paused (a timed pause set in the admin panel). "paused" and an unchanged choice leave the chat switch and the
            // pause alone; choosing On or Off while a pause runs ends the pause, so what is saved is what the page said.
            const current = before.chatSwitchedOff ? 'false' : before.chatPausedUntil ? 'paused' : 'true';
            const choice = ['true', 'false', 'paused'].includes(b.chatEnabled) ? b.chatEnabled : current;
            const switchChanged = choice !== 'paused' && choice !== current;
            await support.saveSettings({
                ...(switchChanged ? { chatEnabled: choice === 'true', chatPausedUntil: null } : {}),
                botEnabled: b.botEnabled === 'true',
                greeting: String(b.greeting ?? ''),
                supportHoursEnabled: b.supportHoursEnabled === 'true',
                supportHoursStart: String(b.supportHoursStart || '08:00'),
                supportHoursEnd: String(b.supportHoursEnd || '17:00'),
                supportHoursTimezone: String(b.supportHoursTimezone || 'Asia/Colombo'),
                supportHoursDays: String(b.supportHoursDays || '1,2,3,4,5'),
                supportOfflineMessage: String(b.supportOfflineMessage || '')
            }, staff.name);
            await store.recordSecurityEvent({ eventType: 'support_settings_changed', actor: staff.name, detail: `Chat ${choice === 'paused' ? 'paused' : choice === 'true' ? 'on' : 'off'}, bot ${b.botEnabled === 'true' ? 'on' : 'paused'}.` });
            return back(res, HERE, 'Settings saved.');
        }
        if (!req.team.allow(res, 'support.bot.manage')) return; // support and admin can maintain bot content; global switches stay admin-only
        if (section === 'kb' && verb === 'delete') { const deleted = await support.deleteKb(id); return back(res, HERE, deleted ? 'Answer deleted.' : 'That answer no longer exists.', deleted ? 'success' : 'error'); }
        if (section === 'kb') {
            const title = String(b.title ?? '').trim(), keywords = String(b.keywords ?? '').trim(), answer = String(b.answer ?? '').trim();
            const linkUrl = String(b.linkUrl ?? '').trim();
            if (!title || !keywords || !answer) return back(res, HERE, 'Fill in title, keywords and answer.', 'error');
            if (title.length > 120 || keywords.length > 600 || answer.length > 800) return back(res, HERE, 'Too long: title up to 120, keywords up to 600 and answer up to 800 characters.', 'error');
            if (linkUrl && !/^(\/[^\s/][^\s]*|https:\/\/[^\s]+)$/.test(linkUrl)) return back(res, HERE, 'The link must start with / (a page of this site) or https://.', 'error');
            const kbId = toInt(b.id);
            const phrases = keywords.split(',').map(value => normalizeText(value)).filter(Boolean);
            const uniquePhrases = new Set(phrases);
            if (uniquePhrases.size !== phrases.length) return back(res, HERE, 'The same keyword phrase appears more than once. Remove duplicate phrases first.', 'error');
            const allAnswers = await support.listKb();
            const duplicate = allAnswers.find(row => Number(row.id) !== kbId && (row.keywords || '').split(',').map(value => normalizeText(value)).some(value => phrases.includes(value)));
            if (duplicate) return back(res, HERE, `That keyword phrase is already used by “${duplicate.title}”. Edit the existing answer or use a more specific phrase.`, 'error');
            const saved = await support.saveKb({ id: kbId, title, keywords, answer, linkUrl: linkUrl || null, enabled: b.enabled === '1' });
            if (!saved) return back(res, HERE, 'That answer no longer exists (someone deleted it). Add it again as a new answer.', 'error');
            return back(res, HERE, 'Answer saved.');
        }
        if (section === 'canned' && verb === 'delete') { const deleted = await support.deleteCanned(id); return back(res, HERE, deleted ? 'Saved reply deleted.' : 'That saved reply no longer exists.', deleted ? 'success' : 'error'); }
        if (section === 'canned') {
            const title = String(b.title ?? '').trim(), text = String(b.body ?? '').trim();
            if (!title || !text) return back(res, HERE, 'Fill in both fields.', 'error');
            if (title.length > 80 || text.length > 800) return back(res, HERE, 'Too long: title up to 80 and text up to 800 characters.', 'error');
            const cannedId = toInt(b.id);
            if (!await support.saveCanned({ id: cannedId, title, body: text })) return back(res, HERE, 'That saved reply no longer exists.', 'error');
            return back(res, HERE, cannedId ? 'Saved reply updated.' : 'Saved reply added.');
        }
        return res.status(404).send('Unknown action.');
    }

    const [kb, canned, settings] = await Promise.all([support.listKb(), support.listCanned(), support.getSettings()]);
    const query = String(req.query.q ?? '').trim().slice(0, 80);
    const normalizedQuery = normalizeText(query);
    const filteredKb = normalizedQuery ? kb.filter(row => normalizeText([row.title, row.keywords, row.answer].join(' ')).includes(normalizedQuery)) : kb;
    const editing = toInt(req.query.edit) ? kb.find(row => Number(row.id) === toInt(req.query.edit)) : null;
    const sel = (v, current) => v === current ? ' selected' : '';
    const canConfigure = can(staff.role, 'support.bot.configure');
    const canManage = can(staff.role, 'support.bot.manage');
    const chatNow = settings.chatSwitchedOff ? 'false' : settings.chatPausedUntil ? 'paused' : 'true';

    const settingsCard = !canConfigure
        ? `<section class="team-card"><h2>Chat settings</h2><p>Chat is <strong>${settings.chatEnabled ? 'on' : (settings.chatPausedUntil ? 'paused for a while' : 'off')}</strong> and the bot is <strong>${settings.botEnabled ? 'on' : 'paused'}</strong>. Only an admin can change these settings.</p></section>`
        : `<section class="team-card"><h2>Chat settings</h2><form method="POST" action="${HERE}/settings" class="admin-form">
            <label>Support chat<select name="chatEnabled">${chatNow === 'paused' ? `<option value="paused" selected>Paused (opens again in ${e(remainingText(settings.chatPausedUntil))})</option>` : ''}<option value="true"${sel('true', chatNow)}>On</option><option value="false"${sel('false', chatNow)}>Off</option></select></label>
            <label>Bot for signed-in students<select name="botEnabled"><option value="true"${sel('true', String(settings.botEnabled))}>On</option><option value="false"${sel('false', String(settings.botEnabled))}>Paused (students go straight to the team)</option></select></label>
            <label>Greeting<textarea name="greeting" rows="2" maxlength="400">${e(settings.greeting)}</textarea></label>
            <hr>
            <h3>Support hours</h3>
            <label>Schedule<select name="supportHoursEnabled"><option value="false"${sel('false', String(settings.supportHoursEnabled))}>Always available</option><option value="true"${sel('true', String(settings.supportHoursEnabled))}>Use support hours</option></select></label>
            <div class="team-hours-grid">
                <label>Opens<input type="time" name="supportHoursStart" value="${e(settings.supportHoursStart)}"></label>
                <label>Closes<input type="time" name="supportHoursEnd" value="${e(settings.supportHoursEnd)}"></label>
            </div>
            <label>Time zone<input name="supportHoursTimezone" maxlength="80" value="${e(settings.supportHoursTimezone)}" placeholder="Asia/Colombo"></label>
            <label>Days of week (1=Mon … 7=Sun)<input name="supportHoursDays" maxlength="20" value="${e(settings.supportHoursDays)}" placeholder="1,2,3,4,5"></label>
            <label>Offline message<textarea name="supportOfflineMessage" rows="3" maxlength="500">${e(settings.supportOfflineMessage)}</textarea></label>
            <p class="team-hint">When the team is outside these hours, students can still leave a message and will see the offline notice. The bot can continue to answer if enabled.</p>
            <button class="admin-button" type="submit">Save settings</button></form></section>`;

    const tryText = String(req.query.try ?? '').trim().slice(0, 300);
    let verdict = '<p><small>Type a message the way a student might write it (English, Singlish or Sinhala letters). Nothing is sent to anyone and no counters change.</small></p>';
    if (tryText) {
        const plan = planBotReply(tryText, kb.filter(row => row.enabled));
        verdict = plan.type === 'answer' ? `<p><strong>The bot answers with “${e(plan.entry.title)}”:</strong></p><p class="team-answer">${e(plan.entry.answer)}${plan.entry.link_url ? ' ' + e(plan.entry.link_url) : ''}</p>`
            : plan.type === 'human' ? '<p>The student asked for a person: the bot <strong>hands the chat to the team</strong> at once.</p>'
            : plan.type === 'small' ? `<p>This is small talk. The bot says: <span class="team-answer">${e(plan.reply)}</span></p>`
            : `<p><strong>No answer found.</strong> ${plan.suggestions.length ? 'The bot offers: ' + plan.suggestions.map(row => '“' + e(row.title) + '”').join(', ') + '.' : 'The bot asks the student to use other words.'}
                Two such misses in a row call the team. <a href="${HERE}?title=${encodeURIComponent(tryText.slice(0, 120))}#add-answer">Add an answer for this</a></p>`;
    }
    const tryCard = `<section class="team-card" id="try-bot"><h2>Try the bot</h2><form method="GET" action="${HERE}" class="admin-form team-inline-form">
            <label>Student message<input name="try" maxlength="300" value="${e(tryText)}" placeholder="for example: i cant log in"></label><button class="admin-button" type="submit">Test</button></form>${verdict}</section>`;

    const prefill = editing ? '' : String(req.query.title ?? '').slice(0, 120); // from the dashboard "Add answer" link
    const editorCard = canManage ? `<section class="team-card" id="add-answer"><h2>${editing ? 'Edit answer' : 'Add an answer'}</h2><form method="POST" action="${HERE}/kb" class="admin-form">
            <input type="hidden" name="id" value="${editing ? editing.id : ''}">
            <label>Title<input name="title" required maxlength="120" value="${e(editing?.title || prefill)}"></label>
            <label>Keywords (comma separated — English, Singlish or Sinhala letters)<textarea name="keywords" rows="2" required maxlength="600">${e(editing?.keywords || '')}</textarea><small>Short phrases a student might write, such as “forgot password, password eka mathaka naha”. Spelling slips, word endings, filler words and word order are forgiven, so there is no need to list every form.</small></label>
            <label>Answer<textarea name="answer" rows="3" required maxlength="800">${e(editing?.answer || '')}</textarea></label>
            <label>Link (optional, / path or https://)<input name="linkUrl" maxlength="300" value="${e(editing?.link_url || '')}"></label>
            <label class="team-check"><input type="checkbox" name="enabled" value="1"${editing && !editing.enabled ? '' : ' checked'}> Enabled</label>
            <button class="admin-button" type="submit">${editing ? 'Save changes' : 'Add answer'}</button></form></section>` : '';

    const kbRow = row => `<tr><td>${e(row.title)}<small class="team-preview">${e(row.keywords.slice(0, 90))}</small></td><td>${row.hits}</td><td>${row.helpful}👍 ${row.unhelpful}👎${row.unhelpful >= 3 && row.unhelpful > row.helpful ? ' <span class="team-chip s-waiting_staff" title="Students mostly rate this answer as not helpful">needs work</span>' : ''}</td><td>${row.enabled ? 'on' : 'off'}</td>
            <td>${canManage ? `<a href="${HERE}?edit=${row.id}">Edit</a> ${ActionForm({ action: `${HERE}/kb/${row.id}/delete`, label: 'Delete', confirm: 'Delete this bot answer?' })}` : ''}</td></tr>`;
    const kbCard = `<section class="team-card"><h2>Bot answers (${kb.length})</h2><div class="admin-table-wrap"><table class="admin-table"><caption class="admin-sr-only">Bot answers</caption><thead><tr><th scope="col">Title</th><th scope="col">Used</th><th scope="col">Helpful</th><th scope="col">State</th><th scope="col"><span class="admin-sr-only">Action</span></th></tr></thead><tbody>
        ${filteredKb.map(kbRow).join('')}</tbody></table></div>
        <form method="GET" action="${HERE}" class="admin-form team-inline-form">
            <label>Search answers<input type="search" name="q" value="${e(query)}" maxlength="80" placeholder="Search title, keywords or answer"></label>
            <button class="admin-button" type="submit">Search</button>
            ${query ? `<a href="${HERE}">Clear search</a>` : ''}
        </form>${filteredKb.length ? '' : '<p class="team-empty">No matching answers found.</p>'}</section>`;

    const editingReply = toInt(req.query.reply) ? canned.find(c => Number(c.id) === toInt(req.query.reply)) : null;
    const cannedCard = `<section class="team-card" id="saved-replies"><h2>Saved replies (${canned.length})</h2>
        ${canManage ? `<form method="POST" action="${HERE}/canned" class="admin-form"><input type="hidden" name="id" value="${editingReply ? editingReply.id : ''}"><label>Title<input name="title" required maxlength="80" value="${e(editingReply?.title || '')}"></label><label>Text<textarea name="body" rows="2" required maxlength="800">${e(editingReply?.body || '')}</textarea></label><button class="admin-button" type="submit">${editingReply ? 'Save changes' : 'Add saved reply'}</button>${editingReply ? ` <a href="${HERE}#saved-replies">Cancel</a>` : ''}</form>` : ''}
        <ul class="team-list">${canned.map(c => `<li><strong>${e(c.title)}</strong> — ${e(c.body.slice(0, 100))}
            ${canManage ? `<a href="${HERE}?reply=${c.id}#saved-replies">Edit</a> ${ActionForm({ action: `${HERE}/canned/${c.id}/delete`, label: 'Delete', confirm: 'Delete this saved reply?' })}` : ''}</li>`).join('')}</ul></section>`;

    const body = `${Eyebrow('Support workspace')}<h1>Bot & saved replies</h1>${Flash(req)}${settingsCard}${tryCard}${editorCard}${kbCard}${cannedCard}`;
    res.send(Page({ title: 'Bot & replies', staff, active: 'bot', body }));
}
