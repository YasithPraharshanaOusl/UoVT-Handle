// /team/support/logout — POST only (the "Log out" button in the top bar).
export default async function (req, res) {
    if (req.method !== 'POST') return res.redirect(303, '/team/support');
    await req.team.signOut();
    res.redirect(303, '/team/support/login');
}
