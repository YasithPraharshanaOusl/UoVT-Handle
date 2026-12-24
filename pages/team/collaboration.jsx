import { adminMay } from '../../lib/admin-auth.js';

export default async function collaboration(req, res) {
    const store = req.app.locals.portalStore;
    try {
        const adminRoute = req.path === '/team/admin/collaboration';
        const developerRoute = req.path === '/team/develop/collaboration';

        if (adminRoute) {
            if (!await adminMay(req, store, 'team.chat.use')) return res.redirect(302, '/team/admin/login');
        } else if (developerRoute) {
            const username = await req.app.locals.developerAuth.require(req, res, { capability: 'team.chat.use' });
            if (!username) return;
        } else {
            return res.status(404).send('Conversation page not found.');
        }

        return res.redirect(303, adminRoute ? '/team/admin/chat' : '/team/develop/chat');
    } catch (error) {
        console.error('Team Chat redirect error:', error);
        return res.status(503).send('Team Chat is temporarily unavailable.');
    }
}
