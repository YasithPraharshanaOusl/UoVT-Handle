// Student settings: how many student accounts are allowed, and how new accounts are handled (read only here).
import { escapeHtml } from '../../../lib/html.js';
import { adminMay } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { pageHeader, sectionTabs, flash } from '../../../lib/admin-sections.js';
import { adminUsername } from '../../../lib/admin-auth.js';
import { readPolicyForm, policiesFromSettings, POLICY_KINDS, isPolicyKind } from '../../../lib/access-policy.js';
import { renderPolicyCards, renderDepartmentRequests, DONE_MESSAGES, ERROR_MESSAGES } from '../../../lib/admin-student-policies.js';

const HERE = '/team/admin/student-settings';

export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.students.manage')) return res.redirect(302, '/team/admin/login');
        if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).send('Method not allowed.');
        await store.initialize();
        if (req.method === 'POST') {
            const actor = (await adminUsername(store)) || 'admin';
            const action = String(req.body?.action || '');
            if (action === 'save-policy') {
                const kind = String(req.body?.kind || '');
                const read = isPolicyKind(kind) ? readPolicyForm(kind, req.body) : { error: 'unknown' };
                if (read.error) return res.redirect(303, `${HERE}?error=policy`);
                await store.saveStudentPolicy(kind, read, actor);
                await store.recordSecurityEvent({ eventType: 'student_access_switch', actor, detail: `${POLICY_KINDS[kind].title}: ${read.mode}${read.until ? ' until ' + read.until : ''}` });
                return res.redirect(303, `${HERE}?done=policy-saved`);
            }
            if (action === 'decide-department-change') {
                const id = /^\d{1,12}$/.test(String(req.body?.id || '')) ? Number(req.body.id) : 0;
                const decision = req.body?.decision === 'approved' ? 'approved' : req.body?.decision === 'declined' ? 'declined' : '';
                if (!id || !decision) return res.redirect(303, `${HERE}?error=gone`);
                const result = await store.decideDepartmentChange(id, decision, actor);
                if (!result.ok) return res.redirect(303, `${HERE}?error=${result.reason === 'save' ? 'save' : 'gone'}`);
                await store.recordSecurityEvent({ eventType: 'student_department_change', actor, detail: `Request ${id} ${decision}` });
                return res.redirect(303, `${HERE}?done=${decision}`);
            }
            return res.redirect(303, `${HERE}?error=gone`);
        }
        const [capacity, settings, departmentRequests] = await Promise.all([store.getUserCapacity(), store.getSystemSettings(), store.getPendingDepartmentChanges()]);
        const done = Object.hasOwn(DONE_MESSAGES, String(req.query.done)) ? flash(DONE_MESSAGES[req.query.done]) : '';
        const failed = Object.hasOwn(ERROR_MESSAGES, String(req.query.error)) ? flash(ERROR_MESSAGES[req.query.error], 'error') : '';
        const limitNotice = {
            saved: flash('Account limit saved.'),
            locked: flash('The developer set this limit, so only the developer can change it.', 'error'),
            invalid: flash('Enter a whole number from 0 to 10,000,000 (0 means no limit).', 'error')
        }[req.query.limit] || '';
        const notice = done + failed + limitNotice;
        const used = capacity.effectiveLimit ? Math.min(100, capacity.total / capacity.effectiveLimit * 100) : 0;
        const meter = capacity.effectiveLimit
            ? `<div class="am-meter ${used >= 90 ? 'is-danger' : used >= 70 ? 'is-warn' : ''}" role="img" aria-label="${used.toFixed(0)} percent of the limit used"><span style="width:${used.toFixed(1)}%"></span></div>` : '';
        const rule = (label, on, detail) => `<li class="am-row"><div class="am-row-main"><p class="am-row-title">${escapeHtml(label)}</p><p class="am-row-sub">${escapeHtml(detail)}</p></div>
            <span class="am-row-meta"><span class="am-pill ${on ? 'is-ok' : ''}">${on ? 'On' : 'Off'}</span></span></li>`;

        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Student settings')}
</head>
<body>
    ${adminTopbar('users')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-student-settings">
        ${pageHeader({ title: 'Students', intro: 'Who can join, how many accounts are allowed and how new accounts are handled.' })}
        ${sectionTabs('students', 'student-settings')}
        ${notice}
        <h2 class="am-section-title">Student access</h2>
        ${renderPolicyCards(policiesFromSettings(settings))}
        ${renderDepartmentRequests(departmentRequests)}
        <div class="am-grid">
            <div class="am-stat"><strong>${capacity.total.toLocaleString()}</strong><span>Student accounts registered</span></div>
            <div class="am-stat"><strong>${capacity.effectiveLimit ? capacity.effectiveLimit.toLocaleString() : 'No limit'}</strong><span>Allowed${capacity.lockedByDeveloper ? ' (set by the developer)' : ''}</span></div>
            <div class="am-stat"><strong>${capacity.effectiveLimit ? capacity.remaining.toLocaleString() : '—'}</strong><span>Places left</span></div>
        </div>
        <div class="am-split">
            <section class="am-card" aria-labelledby="limitHeading">
                <div class="am-card-head"><div><h2 id="limitHeading">Student account limit</h2><p>When the limit is reached, new students cannot register until you raise it.</p></div></div>
                ${meter}
                ${capacity.lockedByDeveloper
                    ? `<p class="am-hint am-gap-lg">🔒 The developer set the limit to <strong>${capacity.developerLimit}</strong>. You can see it but cannot change it.</p>`
                    : `<form action="/team/admin/account-limit" method="POST" class="am-form am-gap-lg">
                        <label>Limit (0 = no limit)<input type="number" name="limit" min="0" max="10000000" step="1" value="${capacity.adminLimit}" required></label>
                        <div class="am-form-actions"><button class="admin-button" type="submit">Save limit</button></div>
                       </form>`}
            </section>
            <section class="am-card" aria-labelledby="rulesHeading">
                <div class="am-card-head"><div><h2 id="rulesHeading">How new accounts are handled</h2><p>These platform controls are set by the developer. You can see them here.</p></div></div>
                <ul class="am-list">
                    ${rule('Registrations open', settings.featureRegistrations !== false, 'Students can create an account on the sign-up page.')}
                    ${rule('Admin approval for new accounts', settings.requireAdminApproval === true, 'A new account waits for you to approve it in All students.')}
                    ${rule('E-mail verification', settings.emailVerificationRequired !== false, 'Students confirm their university e-mail before they sign in.')}
                </ul>
                <p class="am-hint am-gap-md">To correct a student's details or change many students at once, open <a href="/team/admin/users">All students</a>.</p>
            </section>
        </div>
    </main>
</body>
</html>`);
    } catch (error) {
        console.error('Admin student settings error:', error);
        if (!res.headersSent) return res.status(500).send(adminErrorPage({ active: 'users', requestId: req.id, message: 'Student settings are unavailable. Please try again later.' }));
    }
}
