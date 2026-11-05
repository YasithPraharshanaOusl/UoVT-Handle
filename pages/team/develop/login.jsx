export default async function(req, res) {
    try {
        return await req.app.locals.developerAuth.handle(req, res);
    } catch (error) {
        console.error('Developer authentication error:', error);
        if (!res.headersSent) return res.status(500).send('Developer authentication is unavailable. Please try again later.');
    }
}
