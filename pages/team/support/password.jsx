// /team/support/password — voluntary password changes and forced first-sign-in updates.
import { Page, Flash, back, e } from '../../../component/team-ui.js';
import { verifyPassword } from '../../../lib/password-hash.js';

export default async function (req, res) {
    const { staff, support } = req.team;
    if (!staff.id) return res.redirect(303, '/team/support'); // the admin's password lives in the server environment, not here

    if (req.method === 'POST') {
        const password = String(req.body?.password ?? '');
        const password2 = String(req.body?.password2 ?? '');
        const currentPassword = String(req.body?.currentPassword ?? '');
        if (password.length < 10 || password.length > 200) return back(res, '/team/support/password', 'Use a new password of at least 10 characters.', 'error');
        if (password !== password2) return back(res, '/team/support/password', 'The new passwords do not match.', 'error');
        if (!staff.mustChange) {
            if (!currentPassword || currentPassword.length > 200) return back(res, '/team/support/password', 'Enter your current password first.', 'error');
            const row = await support.findStaff(staff.username);
            if (!row || !await verifyPassword(currentPassword, row.password_salt, row.password_hash)) {
                return back(res, '/team/support/password', 'Your current password is not correct.', 'error');
            }
            if (currentPassword === password) return back(res, '/team/support/password', 'Choose a different password.', 'error');
        }
        await support.setStaffPassword(staff.id, password, false);
        await req.team.signOut();
        return res.redirect(303, '/team/support/login?ok=' + encodeURIComponent('Password updated. Please sign in again.'));
    }

    res.send(Page({ title: 'Change password', staff, body: `<section class="admin-auth-card team-login"><h1>Choose a new password</h1>
            ${staff.mustChange ? '<p>Your account was created with a temporary password. Choose your own password to continue.</p>' : '<p>For security, confirm your current password before changing it.</p>'}${Flash(req)}
            <form method="POST" action="/team/support/password" class="admin-form" autocomplete="off">
            ${staff.mustChange ? '' : '<label>Current password<div class="team-password-control"><input id="supportCurrentPassword" type="password" name="currentPassword" required maxlength="200" autocomplete="current-password"><button class="team-password-toggle" type="button" data-password-toggle="supportCurrentPassword" aria-label="Show password" aria-pressed="false">Show</button></div></label>'}
            <label>New password (10+ characters)<div class="team-password-control"><input id="supportNewPassword" type="password" name="password" required minlength="10" maxlength="200" autocomplete="new-password"><button class="team-password-toggle" type="button" data-password-toggle="supportNewPassword" aria-label="Show password" aria-pressed="false">Show</button></div></label>
            <label>Repeat new password<div class="team-password-control"><input id="supportNewPassword2" type="password" name="password2" required minlength="10" maxlength="200" autocomplete="new-password"><button class="team-password-toggle" type="button" data-password-toggle="supportNewPassword2" aria-label="Show password" aria-pressed="false">Show</button></div></label>
            <button class="admin-button" type="submit">Update password</button></form></section>` }));
}
