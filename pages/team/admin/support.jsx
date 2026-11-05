// The bot controls moved to the support workspace (/team/bot). Old bookmarks keep working.
export default async function(req, res) {
    return res.redirect(302, '/team/support/bot');
}
