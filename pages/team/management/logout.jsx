export default async function (req, res) {
    if (req.method !== 'POST') return res.redirect(303, '/team/management/dashboard');
    await req.management.signOut();
    res.redirect(303, req.management.manager?.isAdmin ? '/team/admin/dashboard' : '/team/management/login');
}
