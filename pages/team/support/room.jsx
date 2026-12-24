export default async function supportRoom(req, res) {
    if (req.team.rest?.length) return res.status(404).send('Page not found.');
    const { staff } = req.team;
    // Support sessions cannot be used as Manager sessions; admins use their established Admin access.
    if (!staff || !['admin','support'].includes(staff.role) || (staff.role === 'support' && staff.approval !== 'approved')) {
        return res.status(403).send('Approved Support or Admin access is required.');
    }
    return res.redirect(303, (staff.role === 'admin' ? '/team/admin/chat' : '/team/support/chat') + '?conversation=support');
}
