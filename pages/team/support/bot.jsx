// /team/support/bot — chat settings, bot answers (the knowledge base) and saved replies.
//   POST /bot/settings               chat on/off, bot on/off, greeting
//   POST /bot/kb                     add or edit a bot answer      POST /bot/kb/<id>/delete
//   POST /bot/canned                 add a saved reply             POST /bot/canned/<id>/delete
import { Page, Eyebrow, Flash, ActionForm, back, parseRest, toInt, e } from '../../../component/team-ui.js';
import { can } from '../../../lib/permissions.js';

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
            const chatChoice = b.chatEnabled === 'true' ? true : b.chatEnabled === 'false' ? false : null;
            // The chat switch only changes (and then ends any timed pause) when the choice differs from the stored switch.
            // While a timed pause is active, "Keep pause" sends no real choice, so saving other fields leaves it paused.
            const switchChanged = chatChoice !== null && (chatChoice === before.chatSwitchedOff || Boolean(before.chatPausedUntil));
            await support.saveSettings({ ...(switchChanged ? { chatEnabled: chatChoice, chatPausedUntil: null } : {}), botEnabled: b.botEnabled === 'true', greeting: String(b.greeting ?? '') }, staff.name);
            const chatLabel = switchChanged ? (chatChoice ? 'on' : 'off') : (before.chatSwitchedOff ? 'off' : before.chatPausedUntil ? 'paused' : 'on');
            await store.recordSecurityEvent({ eventType: 'support_settings_changed', actor: staff.name, detail: `Chat ${chatLabel}, bot ${b.botEnabled === 'true' ? 'on' : 'paused'}.` });
            return back(res, HERE, 'Settings saved.');
        }
        // Answers and saved replies are admin-only; support agents can still read this page.
        if ((section === 'kb' || section === 'canned') && !req.team.allow(res, 'support.bot.configure')) return;
        if (section === 'kb' && verb === 'delete') { await support.deleteKb(id); return back(res, HERE, 'Answer deleted.'); }
        if (section === 'kb') {
            const title = String(b.title ?? '').trim(), keywords = String(b.keywords ?? '').trim(), answer = String(b.answer ?? '').trim();
            const linkUrl = String(b.linkUrl ?? '').trim();
            if (!title || !keywords || !answer) return back(res, HERE, 'Fill in title, keywords and answer.', 'error');
            if (linkUrl && !/^(\/[^\s/][^\s]*|https:\/\/[^\s]+)$/.test(linkUrl)) return back(res, HERE, 'The link must be a / page on this site or start with https://.', 'error');
            await support.saveKb({ id: toInt(b.id), title: title.slice(0, 120), keywords: keywords.slice(0, 600), answer: answer.slice(0, 800), linkUrl: linkUrl || null, enabled: b.enabled === '1' });
            return back(res, HERE, 'Answer saved.');
        }
        if (section === 'canned' && verb === 'delete') { await support.deleteCanned(id); return back(res, HERE, 'Saved reply deleted.'); }
        if (section === 'canned') {
            const title = String(b.title ?? '').trim(), text = String(b.body ?? '').trim();
            if (!title || !text) return back(res, HERE, 'Fill in both fields.', 'error');
            await support.saveCanned({ title: title.slice(0, 80), body: text.slice(0, 800) });
            return back(res, HERE, 'Saved reply added.');
        }
        return res.status(404).send('Unknown action.');
    }

    const [kb, canned, settings] = await Promise.all([support.listKb(), support.listCanned(), support.getSettings()]);
    const editing = toInt(req.query.edit) ? kb.find(row => Number(row.id) === toInt(req.query.edit)) : null;
    const sel = (v, current) => v === current ? ' selected' : '';
    const chatOn = !settings.chatSwitchedOff && !settings.chatPausedUntil;
    const canConfigure = can(staff.role, 'support.bot.configure');

    const settingsCard = !canConfigure
        ? `<section class="team-card"><h2>Chat settings</h2><p>Chat is <strong>${settings.chatEnabled ? 'on' : (settings.chatPausedUntil ? 'paused for a while' : 'off')}</strong> and the bot is <strong>${settings.botEnabled ? 'on' : 'paused'}</strong>. Only an admin can change these.</p></section>`
        : `<section class="team-card"><h2>Chat settings</h2>${settings.chatPausedUntil ? `<p class="team-hint" role="status">Chat is paused right now until ${e(new Date(settings.chatPausedUntil).toLocaleString())}. “Paused — keep pause” leaves it paused; choosing On ends the pause now.</p>` : ''}<form method="POST" action="${HERE}/settings" class="admin-form">
            <label>Support chat<select name="chatEnabled">${settings.chatPausedUntil ? '<option value="paused" selected>Paused — keep pause</option>' : ''}<option value="true"${sel('true', String(chatOn))}>On</option><option value="false"${sel('false', String(settings.chatSwitchedOff))}>Off</option></select></label>
            <label>Bot for signed-in students<select name="botEnabled"><option value="true"${sel('true', String(settings.botEnabled))}>On</option><option value="false"${sel('false', String(settings.botEnabled))}>Paused (students go straight to the team)</option></select></label>
            <label>Greeting<textarea name="greeting" rows="2" maxlength="400">${e(settings.greeting)}</textarea></label>
            <button class="admin-button" type="submit">Save</button></form></section>`;

    const prefill = editing ? '' : String(req.query.title ?? '').slice(0, 120); // from the dashboard "Add answer" link
    const editorCard = !canConfigure ? '' : `<section class="team-card" id="add-answer"><h2>${editing ? 'Edit answer' : 'Add an answer'}</h2><form method="POST" action="${HERE}/kb" class="admin-form">
            <input type="hidden" name="id" value="${editing ? editing.id : ''}">
            <label>Title<input name="title" required maxlength="120" value="${e(editing?.title || prefill)}"></label>
            <label>Keywords (comma separated — English, Sinhala or Singlish)<textarea name="keywords" rows="2" required maxlength="600">${e(editing?.keywords || '')}</textarea></label>
            <label>Answer<textarea name="answer" rows="3" required maxlength="800">${e(editing?.answer || '')}</textarea></label>
            <label>Link (optional, / path or https://)<input name="linkUrl" maxlength="300" value="${e(editing?.link_url || '')}"></label>
            <label class="team-check"><input type="checkbox" name="enabled" value="1"${editing && !editing.enabled ? '' : ' checked'}> Enabled</label>
            <button class="admin-button" type="submit">${editing ? 'Save changes' : 'Add answer'}</button></form></section>`;

    const kbRow = row => `<tr><td>${e(row.title)}<small class="team-preview">${e(row.keywords.slice(0, 90))}</small></td><td>${row.hits}</td><td>${row.helpful}👍 ${row.unhelpful}👎</td><td>${row.enabled ? 'on' : 'off'}</td>
            <td>${canConfigure ? `<a href="${HERE}?edit=${row.id}">Edit</a> ${ActionForm({ action: `${HERE}/kb/${row.id}/delete`, label: 'Delete', confirm: 'Delete this bot answer?' })}` : '—'}</td></tr>`;
    const kbCard = `<section class="team-card"><h2>Bot answers (${kb.length})</h2>${canConfigure ? '' : '<p class="team-hint">Only an admin can add or change bot answers.</p>'}<div class="admin-table-wrap"><table class="admin-table"><caption class="admin-sr-only">Bot answers</caption><thead><tr><th scope="col">Title</th><th scope="col">Used</th><th scope="col">Helpful</th><th scope="col">State</th><th scope="col"><span class="admin-sr-only">Action</span></th></tr></thead><tbody>
        ${kb.map(kbRow).join('')}</tbody></table></div></section>`;

    const cannedCard = `<section class="team-card"><h2>Saved replies (${canned.length})</h2>
        ${canConfigure ? `<form method="POST" action="${HERE}/canned" class="admin-form"><label>Title<input name="title" required maxlength="80"></label><label>Text<textarea name="body" rows="2" required maxlength="800"></textarea></label><button class="admin-button" type="submit">Add saved reply</button></form>` : '<p class="team-hint">Only an admin can add or remove saved replies.</p>'}
        <ul class="team-list">${canned.map(c => `<li><strong>${e(c.title)}</strong> — ${e(c.body.slice(0, 100))}
            ${canConfigure ? ActionForm({ action: `${HERE}/canned/${c.id}/delete`, label: 'Delete', confirm: 'Delete this saved reply?' }) : ''}</li>`).join('')}</ul></section>`;

    const body = `${Eyebrow('Support workspace')}<h1>Bot & saved replies</h1>${Flash(req)}${settingsCard}${editorCard}${kbCard}${cannedCard}`;
    res.send(Page({ title: 'Bot & replies', staff, active: 'bot', body }));
}
