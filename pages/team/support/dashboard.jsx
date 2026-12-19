// /team/support/dashboard — numbers about the queue and the bot.
import { Page, Eyebrow, Stat, Card, ActionForm, e, duration } from '../../../component/team-ui.js';
import { can } from '../../../lib/permissions.js';

export default async function (req, res) {
    const { staff, support } = req.team;
    const s = await support.getStats();
    const rated = s.helpful + s.unhelpful;
    const supportRating = s.support_rating_average == null ? '—' : `${Number(s.support_rating_average).toFixed(1)} / 5`;
    const mayAdd = can(staff.role, 'support.bot.configure'); // only admins change the bot's answers, so only they get the link
    const misses = s.misses.length
        ? `<ul>${s.misses.map(m => `<li>${e(m.question)} <span class="team-chip">${m.times}×</span>${mayAdd ? ` <a href="/team/support/bot?title=${encodeURIComponent(m.question.slice(0, 120))}#add-answer">Add answer</a>` : ''}</li>`).join('')}</ul>${mayAdd ? '<p><small>"Add answer" opens Bot &amp; replies with the question filled in.</small></p>' : '<p><small>An admin can turn these into bot answers.</small></p>'}`
        : '<p class="team-empty">None yet.</p>';
    const body = `${Eyebrow('Support workspace')}<h1>Dashboard</h1>
        <div class="team-stats">${Stat('Needs attention', s.active, s.unassigned + ' unassigned')}${Stat('Waiting for staff', s.waiting, 'oldest ' + duration(s.oldest_wait_s))}
        ${Stat('Sent to admin', s.escalated, s.openHandoffs + ' open requests')}${Stat('With the bot', s.with_bot, 'right now')}
        ${Stat('Opened (7 days)', s.opened_7d, s.closed_7d + ' closed')}${Stat('First reply time', duration(s.avg_first_response_s), 'average, last 7 days')}
        ${Stat('Bot answers helpful', rated ? Math.round(s.helpful / rated * 100) + '%' : '—', rated + ' ratings')}${Stat('Support team rating', supportRating, s.support_rating_count + ' ratings')}${Stat('Guests waiting', s.open_guests, 'contact-only chats')}</div>
        ${Card('Questions the bot could not answer', misses)}
        ${can(staff.role, 'support.export') ? Card('Backup', `<p>${support.kind === 'mongodb' ? 'The support chat is kept in MongoDB, outside the main database backup.' : 'The support chat is kept in the main database, but the scheduled backup does not include the chat tables.'} Download a copy (JSON, contains e-mails and chat text).</p>${ActionForm({ action: '/team/support/export', label: 'Download all chats (JSON)', variant: 'primary' })}`) : ''}`;
    res.send(Page({ title: 'Dashboard', staff, active: 'dashboard', body }));
}
