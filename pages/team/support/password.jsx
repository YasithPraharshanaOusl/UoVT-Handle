// /team/support/password — a staff member chooses their own password (forced after the first sign-in).
import { Page, Flash, back } from '../../../component/team-ui.js';

export default async function (req, res) {
    const { staff, support } = req.team;
    if (!staff.id) return res.redirect(303, '/team/support'); // the admin's password lives in .env, not here
    if (req.method === 'POST') {
        const password = String(req.body?.password ?? '');
        if (password.length < 10 || password.length > 200) return back(res, '/team/support/password', 'Use at least 10 characters.', 'error');
        await support.setStaffPassword(staff.id, password, false);
        await req.team.signOut();
        return res.redirect(303, '/team/support/login');
    }
    res.send(Page({ title: 'Change password', body: `<section class="admin-auth-card team-login"><h1>Choose a new password</h1>${staff.mustChange ? '<p>Your account was created with a temporary password. Choose your own to continue.</p>' : ''}${Flash(req)}
            <form method="POST" action="/team/support/password" class="admin-form"><label>New password (10+ characters)<input type="password" name="password" required minlength="10" maxlength="200" autocomplete="new-password"></label>
            <button class="admin-button" type="submit">Save password</button></form></section>` }));
}
