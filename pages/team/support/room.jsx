import { Page } from '../../../component/team-ui.js';
import { handleSupportGroup } from '../../../lib/support-group-page.js';

export default async function supportRoom(req, res) {
    if (req.team.rest?.length) return res.status(404).send('Page not found.');
    const { staff, store } = req.team;
    // Support sessions cannot be used as Manager sessions; admins use their established Admin access.
    if (!staff || !['admin','support'].includes(staff.role) || (staff.role === 'support' && staff.approval !== 'approved')) {
        return res.status(403).send('Approved Support or Admin access is required.');
    }
    return handleSupportGroup(req, res, { user: staff, store, action: '/team/support/room',
        render: body => Page({ title: 'Support team chat', staff, active: 'room', body }) });
}
