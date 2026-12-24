export default async function managementSupportRoom(req, res) {
    if (req.management.rest?.length) return res.status(404).send('Page not found.');
    return res.redirect(303, '/team/chat');
}
