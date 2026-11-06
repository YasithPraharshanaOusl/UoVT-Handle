// /team/support/dashboard — numbers about the queue and the bot.
import { Page, Eyebrow, Stat, Card, e, duration } from '../../../component/team-ui.js';

export default async function (req, res) {
    const { staff, support } = req.team;
    const s = await support.getStats();
    const rated = s.helpful + s.unhelpful;
    const misses = s.misses.length
        ? `<ul>${s.misses.map(m => `<li>${e(m.question)} <span class="team-chip">${m.times}×</span></li>`).join('')}</ul><p><small>Turn a common one into an answer on <a href="/team/support/bot">Bot & replies</a>.</small></p>`
        : '<p class="team-empty">None yet.</p>';
    const body = `${Eyebrow('Support workspace')}<h1>Dashboard</h1>
        <div class="team-stats">${Stat('Needs attention', s.active, s.unassigned + ' unassigned')}${Stat('Waiting for staff', s.waiting, 'oldest ' + duration(s.oldest_wait_s))}
        ${Stat('Sent to admin', s.escalated, s.openHandoffs + ' open requests')}${Stat('With the bot', s.with_bot, 'right now')}
        ${Stat('Opened (7 days)', s.opened_7d, s.closed_7d + ' closed')}${Stat('First reply time', duration(s.avg_first_response_s), 'average, last 7 days')}
        ${Stat('Bot answers helpful', rated ? Math.round(s.helpful / rated * 100) + '%' : '—', rated + ' ratings')}${Stat('Guests waiting', s.open_guests, 'contact-only chats')}</div>
        ${Card('Questions the bot could not answer', misses)}`;
    res.send(Page({ title: 'Dashboard', staff, active: 'dashboard', body }));
}
