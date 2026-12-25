import { TERMS_VERSION } from '../lib/legal-text.js';
import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { pageTitle } from '../lib/ui-config.js';
import { handlePublic } from '../lib/public-resources.js'; import { getLibraryDatabase } from '../lib/library-data.js';
import { degreeCourseField } from '../lib/degree-course-field.js';
import { formatDashboardDate } from '../lib/dashboard-stats.js';
import { studentSemesterOptions, campusRegistrationField } from '../lib/student-form-fields.js';
import { PERIOD_PRE, readPeriod, periodLabel, PERIOD_COMMON, semesterCode, semesterNumber } from '../lib/library-period.js';
import { normalizeUsername, normalizeUniversityEmail, validateStudentProfile, isStudentProfileComplete } from '../lib/student-profile.js';
import { maxStudentSemesterCount, periodsPerYearOf } from '../lib/study-period.js'; import { termLabelOfProfile, termWord } from '../lib/term-structure.js';
import { changeRecoveryEmail, renderRecoveryEmailForm } from '../lib/recovery-email.js';
import { emailNoticeMode, fillEmailHelp } from '../lib/signup-email-notice.js';
import { startSession, makeSessionCookie, getSessionToken, getSessionUsername, effectiveSettings, verifyPassword, accountAreaClosed } from '../lib/student-signin.js';
import { policiesFromSettings, studentMessage, organisationChanged } from '../lib/access-policy.js';
import { isDatabaseCertificateError, renderDatabaseSetupMessage, renderDatabaseCertificateMessage } from '../lib/database-setup-pages.js';
import { changeOf, currentLabel, requestedLabel, studentNotice } from '../lib/department-change.js';

const scrypt = promisify(scryptCallback);
const PASSWORD_RESET_TTL_SECONDS = 1800;
const EMAIL_VERIFICATION_TTL_SECONDS = 86400;
// The version recorded with each account is the date the Terms last changed; it is set in lib/legal-text.js.
export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        const action = req.params?.action || 'index';

        if (action === 'dashboard' || action === 'index') return await handleDashboard(req, res, store);
        if (action === 'settings') return await handleSettings(req, res, store);
        if (action === 'complete-profile') return await handleCompleteProfile(req, res, store);
        if (action === 'login') return await handleLogin(req, res, store);
        if (action === 'signup') return await handleSignup(req, res, store);
        if (action === 'forgot-password') return await handleForgotPassword(req, res, store);
        if (action === 'reset-password') return await handleResetPassword(req, res, store);
        if (action === 'verify-email') return await handleVerifyEmail(req, res, store);
        if (action === 'resend-verification') return await handleResendVerification(req, res, store);
        if (action === 'appeal') return await handleAppeal(req, res, store); if (action === 'public') return await handlePublic(req, res, store, { getSessionUsername, isStudentProfileComplete, renderStudentSidebar, pageTitle, nav: `<nav.comp></nav.comp>`, footer: `<footer.comp></footer.comp>` });
        if (action === 'logout') return await handleLogout(req, res, store);
        if (action !== 'learn') return res.status(404).send('Account page not found.');

        res.setHeader('Cache-Control', 'private, no-cache'); // the page is a frame without personal data: the browser may keep it for Back, and portal-menu.js re-checks the session
        const username = await getSessionUsername(req, store);
        if (!username) {
            return res.redirect(302, '/account/login');
        }
        const studentProfile = await store.getStudentProfile(username);
        if (!isStudentProfileComplete(studentProfile)) {
            return res.redirect(302, '/account/complete-profile');
        }

        // The page holds no data: the menu (categories, Pin Board, announcements) comes from GET /api/student/portal and the library from
        // GET /api/student/library. The category in the address is only checked for its shape here; the scripts check it against the menu.
        const pageClass = /^[A-Za-z0-9_-]{1,40}$/.test(String(req.query.class || '')) ? String(req.query.class) : '';
        const maxSemesters = maxStudentSemesterCount(studentProfile), termLabel = termLabelOfProfile(studentProfile);
        const requestedSemester = readPeriod(String(req.query.semNumber ?? '1'));
        const currentSemester = readPeriod(studentProfile.current_semester, { common: false }) ?? 1;
        const requestedNumber = semesterNumber(requestedSemester);
        const semNumber = String(requestedSemester !== null
            && (requestedSemester === PERIOD_COMMON || requestedSemester === PERIOD_PRE || requestedNumber <= maxSemesters)
            ? requestedSemester : currentSemester); // 0 = Common, 9 = Pre-academic, 10-17 encode semesters 9-16
        const appVersion = req.app.locals.appVersion || 'dev';
        const cacheSuffix = String(appVersion) + '-' + String(studentProfile.username || username);

        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${pageTitle('Learning portal')}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet">
    <link href="/css/account-bell.css" rel="stylesheet"><link href="/css/portal-menu.css" rel="stylesheet"><link href="/css/category-icons.css" rel="stylesheet">
    <link href="/css/library-cards.css" rel="stylesheet"><link href="/css/student-responsive.css" rel="stylesheet"><link href="/css/student-kit.css" rel="stylesheet"><link href="/css/portal-mobile.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <div class="main-layout">
        ${renderStudentSidebar({ active: pageClass, semester: semNumber, shell: cacheSuffix })}
        <main class="content portal-content" id="library" data-category="${escapeHtml(pageClass)}" data-semester="${semNumber}" data-term-label="${escapeHtml(termLabel)}" data-periods-per-year="${periodsPerYearOf(studentProfile)}" data-cache-key="${escapeHtml('ullms-library-v4-' + String(appVersion) + '-' + String(studentProfile.username || username))}">
            <div class="account-bell" id="accountBell"></div>
            <section class="account-hero">
                <p class="account-eyebrow">ULLMS STUDENT LEARNING PORTAL</p>
                <h1>Learning library</h1>
                <p>Choose a collection and ${escapeHtml(termLabel.toLowerCase())} to explore your study resources.</p>
            </section>
            <div id="menuNotices"></div>
            <div class="content-heading" aria-live="polite">
                ${content.getPageHeader(pageClass)}
            </div>
            ${content.renderSemesterTabs(semNumber, pageClass, maxSemesters, termLabel)}
            <section class="resource-tools" aria-label="Search resources">
                <label for="resourceSearch">Find a subject
                    <input id="resourceSearch" type="search" placeholder="Search subjects..." autocomplete="off" list="recentSearches"><datalist id="recentSearches"></datalist>
                </label>
                <p id="resourceCount" aria-live="polite"></p>
            </section>
            <div id="resourceResults" aria-live="polite"></div>
        </main>
    </div>
    <footer.comp></footer.comp>
    <script src="/js/category-icons.js" defer></script><script src="/js/portal-menu.js" defer></script><script src="/js/portal-drawer.js" defer></script><script src="/js/student-kit.js" defer></script>
    <script src="/js/library-card.js" defer></script>
    <script src="/js/library.js" defer></script><script src="/js/overview-hero.js" defer></script><script src="/js/tv-keypad.js" defer></script>
</body>
</html>`);
    } catch (error) {
        console.error('Account route error:', error);
        if (!res.headersSent) {
            if (error.code === 'PORTAL_DATABASE_NOT_CONFIGURED') {
                return renderDatabaseSetupMessage(res);
            }
            if (isDatabaseCertificateError(error)) {
                return renderDatabaseCertificateMessage(res);
            }
            return res.status(500).send('Account service is unavailable. Please try again later.');
        }
    }
}

const LOGIN_MAX_ATTEMPTS = Math.min(Math.max(Number(process.env.LOGIN_MAX_ATTEMPTS) || 5, 3), 20);
const NOT_FOUND_MESSAGE = 'Username or password is incorrect. If you are new here, create a student account below.'; // same text for unknown username and wrong password
const LOCKED_MESSAGE = 'Too many failed sign-in attempts on this account, so it is paused for a short time (about 15 minutes). Wait and try again, or use "Forgot password" to sign in sooner.';

async function handleLogin(req, res, store) {
    // The admin closed the account area (Student settings > Account page): nobody can sign in while it is closed. A representative's
    // own sign-in (/account/login?next=/team/representative) is not an account-area sign-in and stays open.
    if (req.query?.next !== '/team/representative' && accountAreaClosed(await store.getSystemSettings())) {
        if (req.method === 'POST') res.status(403);
        return renderAuthPage(res, 'login', studentMessage('account', { effective: 'block' }));
    }
    if (req.method === 'POST') {
        const { security } = req.app.locals;
        const throttle = await security.checkThrottle(req, 'student');
        if (throttle.blocked) {
            res.setHeader('Retry-After', String(throttle.retryAfter));
            res.status(429);
            return renderAuthPage(res, 'login', `Too many failed attempts. Please wait ${security.describeWait(throttle.retryAfter)} and try again.`);
        }

        const username = normalizeUsername(req.body?.username);
        const password = req.body?.password;
        if (!username || typeof password !== 'string' || password.length > 1024) {
            await security.recordFailure(req, 'student', { detail: 'Sign-in with an invalid username or password format.' });
            res.status(401);
            return renderAuthPage(res, 'login', NOT_FOUND_MESSAGE);
        }

        const user = await store.findUser(username);
        if (!user) {
            const failure = await security.recordFailure(req, 'student', { username, detail: 'Sign-in for an unknown username.' });
            if (failure.deviceBlocked) return res.status(403).send('This device has been blocked after repeated failed attempts.');
            res.status(401);
            return renderAuthPage(res, 'login', NOT_FOUND_MESSAGE);
        }
        if (user.accountLocked === true) {
            res.status(403);
            return renderAuthPage(res, 'login', LOCKED_MESSAGE);
        }

        if (await verifyPassword(password, user)) {
            let reactivated = false;
            if (user.account_active === false && (user.blockedPermanent === true || user.blockedUntil)) {
                const until = user.blockedUntil ? new Date(user.blockedUntil).toLocaleDateString('en-GB', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
                res.status(403);
                return renderAuthPage(res, 'login', user.blockedPermanent === true || !until
                    ? 'This account has been blocked. If you think this is a mistake, you can ask the administrator to look at it again.'
                    : 'This account is blocked until ' + until + '. You can sign in again after that day. If you think this is a mistake, you can ask the administrator to look at it again.',
                'error', { appealUsername: username });
            }
            if (user.account_active === false) {
                // The student paused their own account: the correct password brings it back. Admin-disabled accounts stay blocked.
                if (user.selfDeactivatedAt && !user.legacy) {
                    reactivated = await store.reactivateSelfDeactivated(username);
                }
                if (!reactivated) {
                    return renderAuthPage(res, 'login', 'This account has been disabled. Please contact the site administrator.');
                }
            }
            if (user.accountApproved === false) {
                return renderAuthPage(res, 'login', 'Your account is waiting for approval by an administrator. You will be able to sign in once it is approved.');
            }
            const settings = await effectiveSettings(req, store);
            if (settings.emailVerificationRequired && !user.legacy && user.emailVerified !== true) {
                return renderAuthPage(
                    res,
                    'login',
                    'Verify your email address before signing in. Use the form below to send a new verification link.',
                    'error',
                    { allowResend: true, username }
                );
            }
            if (user.legacy) {
                await store.createUser(user);
            }
            if (!user.legacy) await store.clearLoginFailures(username);
            await security.recordSuccess(req, 'student');
            await startSession(username, req, res, store, req.body?.trustDevice === 'yes');
            try { await store.recordStudentLogin(username); } catch (error) { console.error('Could not record sign-in:', error.message); }
            const next = req.query?.next;
            const returnTo = typeof next === 'string' && (next === '/team/representative'
                || /^\/team\/lecturer\/sets\/[A-Za-z0-9_-]{1,64}$/.test(next)) ? next : null;
            return res.redirect(303, returnTo || (reactivated ? '/account/dashboard?welcome=back' : '/account'));
        }

        // Wrong password: count it against the account, the device and the network address.
        const { deviceHash } = security.identify(req);
        const attempt = user.legacy
            ? { found: false, failedCount: 0, locked: false, newlyLocked: false }
            : await store.recordLoginFailure(username, deviceHash, LOGIN_MAX_ATTEMPTS);
        const failure = await security.recordFailure(req, 'student', { username, detail: 'Wrong password.' });
        if (attempt.newlyLocked) {
            await security.blockDevice(
                deviceHash,
                `Locked "${username}" after ${LOGIN_MAX_ATTEMPTS} failed login attempts`,
                'system', { auto: true, username }
            );
            await store.recordSecurityEvent({
                eventType: 'account_locked', severity: 'warning', subject: username, deviceHash,
                detail: `Account locked after ${LOGIN_MAX_ATTEMPTS} failed login attempts; the device was blocked.`
            });
            await store.createNotification({
                audience: 'admin', kind: 'account-locked', severity: 'warning',
                title: `Account locked: ${username}`,
                message: `${username} was paused for a short time after ${LOGIN_MAX_ATTEMPTS} wrong passwords and the device (ref ${deviceHash.slice(0, 8)}) was blocked for a while. It unlocks by itself; you can also approve it in User management or the student can reset the password.`,
                dedupeKey: `account-locked-${username}`
            });
            await store.createNotification({
                audience: 'developer', kind: 'account-locked', severity: 'info',
                title: `Account locked: ${username}`,
                message: `${username} was locked after repeated failed logins from device ref ${deviceHash.slice(0, 8)}.`,
                dedupeKey: `account-locked-${username}`
            });
        }
        if (attempt.locked) {
            res.status(403);
            return renderAuthPage(res, 'login', LOCKED_MESSAGE);
        }
        if (failure.deviceBlocked) return res.status(403).send('This device has been blocked after repeated failed attempts.');
        res.status(401);
        return renderAuthPage(res, 'login', NOT_FOUND_MESSAGE);
    }
    if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
    return renderAuthPage(
        res,
        'login',
        req.query.verified === 'success'
            ? 'Your email is verified. You can now log in with your username and password.'
            : req.query.reset === 'success'
                ? 'Your password has been updated. You can now log in.'
                : req.query.deactivated === '1'
                    ? 'Your account is deactivated. Sign in again whenever you like and it will be reactivated.'
                    : req.query.deleted === '1'
                        ? 'Your account and its data have been deleted.'
                        : '',
        req.query.verified === 'success' || req.query.reset === 'success' || req.query.deactivated === '1' || req.query.deleted === '1' ? 'success' : 'error',
        { loggedOut: req.query.loggedout === '1' }
    );
}

async function handleSignup(req, res, store) {
    if (await getSessionUsername(req, store)) return res.redirect(302, '/account');
    // What the page says under the e-mail box depends on whether this site can really send e-mail (every render of the sign-up page, error pages too).
    // If the settings cannot be read the page still opens, with the sentence that promises nothing.
    res.locals = res.locals || {};
    try {
        const noticeSettings = await effectiveSettings(req, store);
        res.locals.emailNoticeMode = emailNoticeMode({
            mailReady: noticeSettings.mailFallback !== true && Boolean(req.app.locals.mailService?.isConfigured?.()),
            verificationRequired: noticeSettings.emailVerificationRequired === true
        });
    } catch (error) {
        res.locals.emailNoticeMode = 'future';
    }
    // The admin's sign-up switch (Student settings > Sign-up): Block closes the page, Approve required (or a Temporary window that has
    // ended) lets students sign up but each account waits for an admin.
    const signupPolicy = policiesFromSettings(await store.getSystemSettings()).signup;
    if (signupPolicy.effective === 'block') {
        if (req.method === 'POST') res.status(403);
        return renderAuthPage(res, 'login', studentMessage('signup', signupPolicy));
    }
    if (req.method === 'POST') {
        const featureSettings = await store.getSystemSettings();
        if (featureSettings.featureRegistrations === false) {
            return renderAuthPage(res, 'signup', 'New student registrations are temporarily paused by the developer.', 'error');
        }
        const username = normalizeUsername(req.body?.username);
        const password = req.body?.password;
        const passwordConfirm = req.body?.passwordConfirm;

        if (!username) {
            return renderAuthPage(res, 'signup', 'Username must be 3–32 characters: letters, numbers, dot, underscore, or hyphen.');
        }
        const organizationOptions = await store.getSignupOrganizationOptions();
        const profileResult = validateStudentProfile(req.body, organizationOptions, { requireRecovery: true });
        if (profileResult.error) {
            return renderAuthPage(res, 'signup', profileResult.error);
        }
        if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
            return renderAuthPage(res, 'signup', 'Password must be at least 8 characters long.');
        }
        if (password !== passwordConfirm) {
            return renderAuthPage(res, 'signup', 'Passwords do not match.');
        }
        if (req.body?.termsAccepted !== 'yes') {
            return renderAuthPage(res, 'signup', 'Please agree to the Terms and Conditions and confirm that you have read the Privacy Notice.');
        }

        const settings = await effectiveSettings(req, store);
        const salt = randomBytes(16).toString('hex');
        const passwordHash = (await scrypt(password, salt, 64)).toString('hex');
        let created;
        try {
            created = await store.createUser({
                username,
                salt,
                passwordHash,
                ...profileResult.profile,
                termsAcceptedAt: new Date().toISOString(),
                termsVersion: TERMS_VERSION,
                requireApproval: settings.mailFallback === true || signupPolicy.effective === 'approve'
            });
        } catch (error) {
            if (error.code === 'PORTAL_EMAIL_BLOCKED') {
                res.status(403);
                return renderAuthPage(res, 'signup', 'This university e-mail address cannot be used to create an account. Please contact the site administrator.');
            }
            if (error.code === 'PORTAL_USER_LIMIT_REACHED') {
                res.status(403);
                return renderAuthPage(res, 'signup', 'New registrations are closed right now because the student account limit has been reached. The administrators have been notified.');
            }
            throw error;
        }

        if (!created) {
            return renderAuthPage(res, 'signup', 'That username, university index number, or university email is already registered. Please check your details or log in.');
        }

        if (settings.emailVerificationRequired) {
            const token = randomBytes(32).toString('base64url');
            await store.createEmailVerification(token, username, EMAIL_VERIFICATION_TTL_SECONDS);
            try {
                await req.app.locals.mailService.sendEmailVerification(profileResult.profile.universityEmail, token);
            } catch (error) {
                await store.deleteEmailVerification(token);
                console.error('Email verification delivery failed:', error.code || 'SMTP_ERROR');
                return renderAuthPage(
                    res,
                    'signup',
                    'Your account was created, but the verification email could not be sent. Log in with your username and password to request a new link.',
                    'error'
                );
            }
            return renderEmailVerificationPage(res, '', 'A verification link has been sent to your university email address. It expires in 24 hours.' + (signupPolicy.effective === 'approve' ? ' An administrator also has to approve your account before you can sign in.' : ''));
        }

        if (settings.requireAdminApproval || signupPolicy.effective === 'approve') {
            return renderAuthPage(res, 'login', 'Your account was created and is waiting for approval by an administrator. You can sign in once it is approved.', 'success');
        }
        await startSession(username, req, res, store);
        return res.redirect(303, '/account');
    }
    if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
    return signupPolicy.effective === 'approve' ? renderAuthPage(res, 'signup', studentMessage('signup', signupPolicy), 'success') : renderAuthPage(res, 'signup');
}

async function handleCompleteProfile(req, res, store) {
    const username = await getSessionUsername(req, store);
    if (!username) return res.redirect(302, '/account/login');

    const currentProfile = await store.getStudentProfile(username);
    if (isStudentProfileComplete(currentProfile)) return res.redirect(302, '/account');
    if (req.method === 'GET') return renderProfileCompletionPage(res, '', currentProfile);
    if (req.method !== 'POST') return res.status(405).send('Method not allowed.');
    if (currentProfile?.organization_request_status === 'pending') {
        res.status(409);
        return renderProfileCompletionPage(res, '', currentProfile);
    }

    const organizationOptions = await store.getSignupOrganizationOptions();
    const profileResult = validateStudentProfile(req.body, organizationOptions);
    if (profileResult.error) {
        return renderProfileCompletionPage(res, profileResult.error, currentProfile);
    }

    try {
        const updated = await store.updateStudentProfile(username, {
            ...profileResult.profile,
            termsAcceptedAt: new Date().toISOString(),
            termsVersion: TERMS_VERSION
        });
        if (!updated) throw new Error('Student account no longer exists.');
    } catch (error) {
        if (error.code === '23505') {
            return renderProfileCompletionPage(
                res,
                'That university index number or university email is already linked to another account. Please check your details.',
                currentProfile
            );
        }
        throw error;
    }
    return res.redirect(303, '/account');
}

// ---- Student settings: change name, study details, campus and password ----
async function handleSettings(req, res, store) {
    res.setHeader('Cache-Control', 'no-store');
    const username = await getSessionUsername(req, store);
    if (!username) return res.redirect(302, '/account/login');
    const profile = await store.getStudentProfile(username);
    if (!isStudentProfileComplete(profile)) return res.redirect(302, '/account/complete-profile');
    // Only a page view needs the signed-in devices; the menu comes from GET /api/student/portal (portal-menu.js).
    const sessions = req.method === 'GET' && typeof store.getStudentSessions === 'function' ? await store.getStudentSessions(username, getSessionToken(req)) : [];
    if (req.method === 'GET') {
        const saved = ['profile', 'password', 'devices', 'recovery'].includes(req.query.saved) ? req.query.saved : '';
        const deviceCount = /^\d+$/.test(String(req.query.count || '')) ? Number(req.query.count) : 0;
        // The newest request to change the department: waiting, or decided and not read yet (it is shown once).
        const change = typeof store.getDepartmentChangeFor === 'function' ? await store.getDepartmentChangeFor(username) : null;
        const departmentNotice = studentNotice(change);
        if (change && change.status !== 'pending') await store.markDepartmentChangeSeen(username);
        return renderSettingsPage(res, profile, { saved, deviceCount, sessions, departmentNotice });
    }
    if (req.method !== 'POST') return res.status(405).send('Method not allowed.');

    if (req.body?.section === 'deactivate' || req.body?.section === 'delete') {
        return await handleAccountRemoval(req, res, store, profile, username, req.body.section);
    }

    if (req.body?.section === 'logout-other-devices') {
        const currentToken = getSessionToken(req);
        const count = await store.deleteOtherStudentSessions(username, currentToken);
        return res.redirect(303, `/account/settings?saved=devices&count=${count}`);
    }

    if (req.body?.section === 'logout-device') {
        const tokenHash = typeof req.body?.sessionToken === 'string' ? req.body.sessionToken : '';
        if (!/^[a-f0-9]{64}$/.test(tokenHash)) return res.status(400).send('Invalid session.');
        const sessions = await store.getStudentSessions(username, getSessionToken(req));
        const session = sessions.find(item => item.token_hash === tokenHash);
        if (!session || session.is_current) return res.status(400).send('That session cannot be terminated.');
        await store.deleteStudentSessionHash(username, tokenHash);
        return res.redirect(303, '/account/settings?saved=devices&count=1');
    }

    if (req.body?.section === 'recovery') {
        if (!await req.app.locals.security.rateLimit(req, res, 'recovery-change', 10, 3600)) return;
        const user = await store.findUser(username);
        const passwordOk = Boolean(user) && !user.legacy && await verifyPassword(String(req.body?.currentPassword ?? ''), user);
        const outcome = await changeRecoveryEmail({ store, username, universityEmail: profile.university_email, body: req.body, passwordOk });
        if (outcome.error) return renderSettingsPage(res.status(400), profile, { recoveryError: outcome.error, form: req.body });
        return res.redirect(303, '/account/settings?saved=recovery&tab=security');
    }

    if (req.body?.section === 'password') {
        const current = req.body?.currentPassword;
        const next = req.body?.password;
        if (typeof current !== 'string' || typeof next !== 'string' || typeof req.body?.passwordConfirm !== 'string') {
            return renderSettingsPage(res.status(400), profile, { passwordError: 'Fill in all three password boxes.' });
        }
        if (next.length < 8 || next.length > 128) return renderSettingsPage(res.status(400), profile, { passwordError: 'The new password must be between 8 and 128 characters.' });
        if (next !== req.body.passwordConfirm) return renderSettingsPage(res.status(400), profile, { passwordError: 'The new passwords do not match.' });
        if (next === current) return renderSettingsPage(res.status(400), profile, { passwordError: 'Choose a password that is different from the current one.' });
        const security = req.app.locals.security;
        const user = await store.findUser(username);
        const allowed = await security.rateLimit(req, res, 'password-change', 10, 3600);
        if (!allowed) return;
        if (!user || user.legacy || !await verifyPassword(current, user)) {
            return renderSettingsPage(res.status(400), profile, { passwordError: 'The current password is not correct.' });
        }
        const salt = randomBytes(16).toString('hex');
        const hash = (await scrypt(next, salt, 64)).toString('hex');
        await store.changeStudentPassword(username, salt, hash, getSessionToken(req));
        return res.redirect(303, '/account/settings?saved=password');
    }

    // Profile section. Email and terms stay as they are; everything else can be changed.
    const displayName = normalizeDisplayName(req.body?.displayName);
    if (displayName === false) {
        return renderSettingsPage(res.status(400), profile, { error: 'Your name must be 2 to 60 characters and cannot contain < or >.', form: req.body });
    }
    const organizationOptions = await store.getSignupOrganizationOptions();
    const result = validateStudentProfile({ ...req.body, universityEmail: profile.university_email, termsAccepted: 'yes' }, organizationOptions);
    if (result.error) return renderSettingsPage(res.status(400), profile, { error: result.error, form: req.body });
    // The admin's department switch (Student settings > Changing the department).
    const departmentPolicy = policiesFromSettings(await store.getSystemSettings()).department;
    let heldChange = null;
    if (departmentPolicy.effective !== 'allowed' && organisationChanged(profile, result.profile)) {
        if (departmentPolicy.effective === 'block') {
            return renderSettingsPage(res.status(403), profile, { error: studentMessage('department', departmentPolicy), form: req.body });
        }
        // Approve required: the rest of the form is saved now; the campus, faculty, department, degree and semester wait for an admin.
        heldChange = changeOf(result.profile);
        result.profile = {
            ...result.profile,
            ...changeOf({
                universityId: profile.university_id, universityName: profile.university_name || profile.university, facultyName: profile.faculty,
                departmentName: profile.department, department: profile.department, faculty: profile.faculty, departmentId: profile.department_id,
                degreeCourseId: profile.degree_course_id, degreeCustom: profile.degree_custom, currentSemester: profile.current_semester
            })
        };
    }
    try {
        const updated = await store.updateStudentProfile(username, {
            ...result.profile,
            displayName: displayName || null,
            termsAcceptedAt: profile.terms_accepted_at || new Date().toISOString(),
            termsVersion: profile.terms_version || TERMS_VERSION
        });
        if (!updated) throw new Error('Student account no longer exists.');
    } catch (error) {
        if (error.code === '23505') {
            return renderSettingsPage(res.status(409), profile, { error: 'That university index number is already linked to another account.', form: req.body });
        }
        throw error;
    }
    if (heldChange) await store.requestDepartmentChange(username, heldChange, { fromLabel: currentLabel(profile), toLabel: requestedLabel(heldChange) });
    return res.redirect(303, '/account/settings?saved=profile');
}

// ---- Deactivate (pause) or permanently delete the student's own account ----
async function handleAccountRemoval(req, res, store, profile, username, kind) {
    const fail = (message, status = 400) => renderSettingsPage(res.status(status), profile, { dangerError: message, dangerKind: kind });
    const password = req.body?.confirmPassword;
    if (typeof password !== 'string' || !password || password.length > 1024) return fail('Enter your current password to continue.');
    if (kind === 'delete' && String(req.body?.confirmText || '').trim() !== 'DELETE') {
        return fail('Type DELETE (capital letters) in the confirmation box to delete your account.');
    }
    const security = req.app.locals.security;
    const allowed = await security.rateLimit(req, res, 'account-removal', 10, 3600);
    if (!allowed) return;
    const user = await store.findUser(username);
    if (!user || user.legacy || !await verifyPassword(password, user)) return fail('That password is not correct.');

    const { deviceHash } = security.identify(req);
    if (kind === 'delete') {
        await store.deleteUser(username);
    } else {
        await store.selfDeactivateAccount(username);
    }
    try {
        await store.recordSecurityEvent({
            eventType: kind === 'delete' ? 'account_deleted_by_student' : 'account_deactivated_by_student',
            severity: 'info', actor: username, subject: username, deviceHash,
            detail: kind === 'delete' ? 'Student deleted their own account.' : 'Student deactivated their own account.'
        });
    } catch (error) {
        console.error('Could not log account change:', error.message);
    }
    res.setHeader('Set-Cookie', makeSessionCookie('', req, true));
    return res.redirect(303, kind === 'delete' ? '/account/login?deleted=1' : '/account/login?deactivated=1');
}

// ---- Student dashboard: a few simple numbers about the account and the library ----
async function handleDashboard(req, res, store) {
    res.setHeader('Cache-Control', 'private, no-cache'); // a frame without personal data, like the learning page
    if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
    const username = await getSessionUsername(req, store);
    if (!username) return res.redirect(302, '/account/login');
    const profile = await store.getStudentProfile(username);
    if (!isStudentProfileComplete(profile)) return res.redirect(302, '/account/complete-profile');
    // The page holds no data: the numbers come from GET /api/student/dashboard (dashboard.js), the menu, Pin Board and notices from
    // GET /api/student/portal (portal-menu.js). Only the cache key of the kept copies is built here.
    const keySuffix = String(req.app.locals.appVersion || 'dev') + '-' + String(profile.username || username);
    const semester = String(readPeriod(profile.current_semester, { common: false }) ?? 1);
    const welcomeBack = req.query.welcome === 'back'
        ? '<p class="auth-success" role="status">Welcome back! Your account has been reactivated.</p>' : '';
    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex">
    <title>${pageTitle('My dashboard')}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet">
    <link href="/css/account-bell.css" rel="stylesheet"><link href="/css/portal-menu.css" rel="stylesheet"><link href="/css/category-icons.css" rel="stylesheet"><link href="/css/dashboard-calm.css" rel="stylesheet"><link href="/css/student-responsive.css" rel="stylesheet"><link href="/css/student-kit.css" rel="stylesheet"><link href="/css/portal-mobile.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <div class="main-layout">
        ${renderStudentSidebar({ active: 'overview', semester, shell: keySuffix })}
        <main class="content portal-content" id="dashboard" data-cache-key="${escapeHtml('ullms-dashboard-v1-' + keySuffix)}">
            <div class="account-bell" id="accountBell"></div>
            <section class="account-hero">
                <p class="account-eyebrow">MY DASHBOARD</p>
                <h1 id="dashName">Hi!</h1>
                <p id="dashSubtitle"></p>
            </section>
            ${welcomeBack}
            <div id="menuNotices"></div><section class="dash-panel dash-recent-panel" id="dashRecentPanel" hidden><h2>Continue where you left off</h2><ul class="dash-recent" id="dashRecent"></ul></section><section class="dash-panel dash-new-panel" id="dashNewPanel" aria-labelledby="dashNewTitle" hidden><h2 id="dashNewTitle">What's new</h2><p class="dash-new-hint">Links added to your library in the last 30 days.</p><ul class="dash-recent dash-new" id="dashNew"></ul><a class="dash-new-more" id="dashNewMore" href="/account/learn">Open the library →</a></section>
            <section class="dash-overview-grid">
                <article class="dash-profile-card" id="dashProfile"></article>
                <div class="dash-grid" id="dashStats" aria-label="Account statistics"></div>
            </section>
            <section class="dash-panel">
                <h2 id="dashLibraryTitle">Your ${escapeHtml(periodLabel(semester, termLabelOfProfile(profile)))} library</h2><form class="dash-search" action="/account/learn" method="get" role="search"><label class="dash-search-label" for="dashSearch">Search the library</label><input id="dashSearch" type="search" name="q" maxlength="80" placeholder="Search subjects…" autocomplete="off" list="recentSearches"><datalist id="recentSearches"></datalist><input type="hidden" name="semNumber" value="${semester}"><button type="submit">Search</button></form>
                <div class="dash-categories" id="dashCategories"></div>
            </section>
            <section class="dash-panel dash-panel-pins" id="dashPinsPanel" hidden>
                <section class="pin-board" id="dashPins" data-pin-board></section>
            </section>
            <section class="dash-panel">
                <h2>Subjects available per ${escapeHtml(termLabelOfProfile(profile).toLowerCase())}</h2><label class="dash-switch"><input type="checkbox" role="switch" id="dashBarsOnly"> <span>Only ${escapeHtml(termLabelOfProfile(profile).toLowerCase())}s with material</span></label>
                <ul class="dash-bars" id="dashBars" aria-label="Subjects per period"></ul>
            </section>
        </main>
    </div>
    <footer.comp></footer.comp>
    <script src="/js/category-icons.js" defer></script><script src="/js/portal-menu.js" defer></script><script src="/js/portal-drawer.js" defer></script><script src="/js/student-kit.js" defer></script>
    <script src="/js/dashboard.js" defer></script><script src="/js/overview-hero.js" defer></script><script src="/js/tv-keypad.js" defer></script>
</body>
</html>`);
}

// The student menu frame: the categories and the Pin Board are drawn by portal-menu.js from GET /api/student/portal.
// `shell` is the suffix of the cache key of the kept copy (app version + username).
function renderStudentSidebar({ active = 'overview', semester = '1', shell = '' } = {}) {
    const safeSemester = String(readPeriod(String(semester)) ?? 1);
    const linkClass = value => active === value ? ' class="active" aria-current="page"' : '';
    return `<aside class="portal-sidebar"><div class="sidebar-scroll-shell"><details class="sidebar-fold" id="sidebarFold" open><summary class="sidebar-fold-toggle"><span aria-hidden="true">☰</span> Menu</summary>
        <header class="sidebar-heading-zone"><p class="sidebar-eyebrow">STUDENT PORTAL</p>
        <h2 class="sidebar-title">My dashboard</h2></header>
        <nav class="sidebar-nav-zone" aria-label="Student navigation"><ul>
            <li><a href="/account"${linkClass('overview')}><svg class="sidebar-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z"/></svg> Overview</a></li><li><a href="/account/public"${linkClass('public')}><svg class="sidebar-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M3 12h18 M12 3c5 5 5 13 0 18 M12 3c-5 5-5 13 0 18"/></svg> Public</a></li>
        </ul>
        <details class="sidebar-library"${['overview', 'public', 'settings'].includes(active) ? '' : ' open'}>
            <summary><svg class="sidebar-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 4h7v16H3z M14 4h7v16h-7z"/></svg> Learning library<svg class="sidebar-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6"/></svg></summary>
            <ul id="menuCategories" data-semester="${safeSemester}" data-cache-key="${escapeHtml('ullms-portal-v1-' + shell)}"></ul>
        </details></nav>
        <div class="sidebar-account-zone"><section class="pin-board pin-board-compact" id="menuPins" data-pin-board></section>
        <p class="sidebar-eyebrow sidebar-eyebrow-spaced">MY ACCOUNT</p>
        <ul>
            <li><a href="/account/settings"${linkClass('settings')}><svg class="sidebar-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3v3 M12 18v3 M3 12h3 M18 12h3 M6 6l2 2 M16 16l2 2 M6 18l2-2 M16 8l2-2 M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10"/></svg> Profile &amp; settings</a></li>
        </ul>
        <form class="account-logout" action="/account/logout" method="POST">
            <button type="submit"><svg class="sidebar-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M10 4H4v16h6 M10 12h11 M17 8l4 4-4 4"/></svg> Log out</button>
        </form></div>
    </details><nav class="sidebar-dot-rail" aria-label="Sidebar quick jump" aria-hidden="true" hidden></nav></div></aside>`;
}

// '' = no name; false = invalid; otherwise the cleaned name.
function normalizeDisplayName(value) {
    if (typeof value !== 'string') return '';
    const name = value.trim().replace(/\s+/g, ' ');
    if (!name) return '';
    return name.length >= 2 && name.length <= 60 && !/[<>\u0000-\u001F]/.test(name) ? name : false;
}

function renderSettingsPage(res, profile, { saved = '', deviceCount = 0, sessions = [], error = '', passwordError = '', recoveryError = '', dangerError = '', dangerKind = '', form = null, departmentNotice = null } = {}) {
    const value = (field, fallback) => escapeHtml(String(form?.[field] ?? fallback ?? ''));
    const dob = profile.date_of_birth instanceof Date ? profile.date_of_birth.toISOString().slice(0, 10) : String(profile.date_of_birth || '').slice(0, 10);
    const semester = Number(form?.currentSemester ?? profile.current_semester);
    const gender = form?.gender ?? profile.gender;
    const semesterOptions = studentSemesterOptions(semester, undefined, termLabelOfProfile(profile));
    const campusDate = value('campusRegisteredOn', String(profile.campus_registered_on || '').slice(0, 10));
    const genderOptions = [['female', 'Female'], ['male', 'Male'], ['other', 'Other'], ['prefer_not_to_say', 'Prefer not to say']]
        .map(([id, label]) => `<option value="${id}"${gender === id ? ' selected' : ''}>${label}</option>`).join('');
    const notice = (text, kind) => text ? `<p class="${kind === 'ok' ? 'auth-success' : 'auth-message'}" role="${kind === 'ok' ? 'status' : 'alert'}">${escapeHtml(text)}</p>` : '';
    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex">
    <title>${escapeHtml(pageTitle('Profile & settings'))}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet"><link href="/css/settings-tabs.css" rel="stylesheet"><link href="/css/account-bell.css" rel="stylesheet"><link href="/css/portal-menu.css" rel="stylesheet"><link href="/css/category-icons.css" rel="stylesheet"><link href="/css/degree.css" rel="stylesheet"><link href="/css/student-responsive.css" rel="stylesheet"><link href="/css/portal-mobile.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <div class="main-layout settings-layout">
        ${renderStudentSidebar({ active: 'settings', semester: profile.current_semester || 1, shell: String(res.req?.app?.locals?.appVersion || 'dev') + '-' + String(profile.username || '') })}
        <main class="content portal-content settings-content"><div class="account-bell" id="accountBell"></div><section class="auth-card signup-card completion-card">
        <header class="settings-heading"><p class="auth-intro"><a href="/account/learn">← Learning library</a> · <a href="/account">My dashboard</a></p>
        <p class="account-eyebrow">MY ACCOUNT</p>
        <h2 role="heading" aria-level="1">Profile &amp; settings</h2></header>
        <nav class="settings-tabs" role="tablist" aria-label="Settings sections">
            <button type="button" class="settings-tab is-active" role="tab" id="settings-tab-profile" data-settings-tab="profile" aria-controls="settings-panel-profile" aria-selected="true" tabindex="0"><span class="settings-tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c.9-3.7 3.9-5.6 7.5-5.6s6.6 1.9 7.5 5.6"/></svg></span><span class="settings-tab-text"><span class="settings-tab-label">Profile details</span><span class="settings-tab-hint">Name, degree, contact</span></span></button>
            <button type="button" class="settings-tab" role="tab" id="settings-tab-security" data-settings-tab="security" aria-controls="settings-panel-security" aria-selected="false" tabindex="-1"><span class="settings-tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="9.5" rx="2.4"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg></span><span class="settings-tab-text"><span class="settings-tab-label">Password &amp; security</span><span class="settings-tab-hint">Sign-in and devices</span></span></button>
            <button type="button" class="settings-tab settings-tab-caution" role="tab" id="settings-tab-danger" data-settings-tab="danger" aria-controls="settings-panel-danger" aria-selected="false" tabindex="-1"><span class="settings-tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h9M18 7h1M5 17h1M10 17h9"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg></span><span class="settings-tab-text"><span class="settings-tab-label">Account controls</span><span class="settings-tab-hint">Sign out or delete</span></span></button>
        </nav>
        ${saved === 'profile' ? notice('Your details were saved.', 'ok') : ''}
        ${departmentNotice ? notice(departmentNotice.text, departmentNotice.kind === 'declined' ? 'error' : 'ok') : ''}
        ${notice(error, 'error')}
        <section class="settings-tab-panel is-active" id="settings-panel-profile" role="tabpanel" aria-labelledby="settings-tab-profile" data-settings-panel="profile"><section class="settings-profile-hero" aria-label="Your student profile"><span class="settings-profile-avatar" aria-hidden="true">${escapeHtml(Array.from(String(profile.display_name || profile.username || 'U').trim() || 'U')[0].toUpperCase())}</span><div class="settings-profile-copy"><p class="settings-profile-name">${escapeHtml(profile.display_name || profile.username || 'Student')}</p><p class="settings-profile-meta">${escapeHtml([profile.university_index_no ? 'Index: ' + profile.university_index_no : '', periodLabel(profile.current_semester, termLabelOfProfile(profile)), profile.department].filter(Boolean).join(' · '))}</p><p class="settings-profile-campus">${escapeHtml(profile.university_name || profile.university || '')}</p></div></section>
        <form action="/account/settings" method="POST">
            <input type="hidden" name="section" value="profile">
            <fieldset class="settings-fieldset settings-personal">
                <legend>Personal details</legend>
                <p class="settings-section-help">Keep your identity details up to date so your learning profile stays accurate.</p>
            <div class="signup-grid settings-form-grid">
                <div class="form-group form-group-wide">
                    <label for="displayName">Your name <span class="optional-label">Shown instead of your username</span></label>
                    <input type="text" id="displayName" name="displayName" minlength="2" maxlength="60" autocomplete="name" value="${value('displayName', profile.display_name)}" placeholder="e.g. Nimal Perera" aria-describedby="displayName-help">
                    <small id="displayName-help" class="field-help">Use the name you want lecturers and classmates to recognise.</small>
                </div>
                <div class="form-group">
                    <label for="usernameShown">Username</label>
                    <input type="text" id="usernameShown" value="${escapeHtml(profile.username || '')}" disabled aria-describedby="username-help">
                    <small id="username-help" class="field-help">Your username is used to sign in and cannot be changed here.</small>
                </div>
                <div class="form-group">
                    <label for="universityIndexNo">University index number</label>
                    <input type="text" id="universityIndexNo" name="universityIndexNo" minlength="3" maxlength="32" autocomplete="off" value="${value('universityIndexNo', profile.university_index_no)}" placeholder="e.g. ET2024001" required aria-describedby="index-help">
                    <small id="index-help" class="field-help">Enter the index number issued by your university.</small>
                </div>
            </div>
            </fieldset>
            <fieldset class="settings-fieldset settings-university">
                <legend>University details</legend>
                <p class="settings-section-help">These details control which learning resources appear in your library.</p>
            <div class="signup-grid settings-form-grid">
                <fieldset class="organization-selectors" data-organization-form data-university="${escapeHtml(String(form?.universityId ?? profile.university_id ?? ''))}" data-department="${escapeHtml(String(form?.departmentId ?? profile.department_id ?? ''))}" data-degree-course="${escapeHtml(String(form?.degreeCourseId ?? profile.degree_course_id ?? ''))}" data-degree-custom="${escapeHtml(profile.degree_custom && typeof profile.degree_custom === 'object' ? JSON.stringify(profile.degree_custom) : '')}">
                    <legend>University / campus → faculty → department</legend>
                    <div class="form-group"><label for="universityId">University / campus</label>
                        <select id="universityId" name="universityId" required disabled><option value="">Loading campuses...</option></select>
                        <input id="universityName" name="universityName" maxlength="100" placeholder="Enter campus name" hidden disabled></div>
                    <div class="form-group"><label for="facultyId">Faculty</label>
                        <select id="facultyId" name="facultyId" required disabled><option value="">Choose your campus first</option></select>
                        <input id="facultyName" name="facultyName" maxlength="100" placeholder="Enter faculty name" hidden disabled></div>
                    <div class="form-group"><label for="departmentId">Department</label>
                        <select id="departmentId" name="departmentId" required disabled><option value="">Choose your faculty first</option></select>
                        <input id="departmentName" name="departmentName" maxlength="100" placeholder="Enter department name" hidden disabled></div>
                    ${degreeCourseField()}
                    <small data-organization-status aria-live="polite" hidden></small>
                </fieldset>
                <div class="form-group"><label for="currentSemester">Current ${escapeHtml(termWord(termLabelOfProfile(profile)))}</label>
                    <select id="currentSemester" name="currentSemester" required aria-describedby="semester-help">${semesterOptions}</select>
                    <small id="semester-help" class="field-help">Choose the ${escapeHtml(termWord(termLabelOfProfile(profile)))} you are currently studying, or Pre-academic if you have not started ${escapeHtml(termLabelOfProfile(profile))} 1.</small></div>
                ${campusRegistrationField(campusDate, text => text)}</div></fieldset>
            <fieldset class="settings-fieldset settings-contact"><legend>Contact &amp; demographics</legend><p class="settings-section-help">Manage your contact and private profile information.</p><div class="signup-grid settings-form-grid"><div class="form-group"><label for="gender">Gender</label>
                    <select id="gender" name="gender" required aria-describedby="gender-help">${genderOptions}</select>
                    <small id="gender-help" class="field-help">This is used only for your profile information.</small></div>
                <div class="form-group"><label for="dateOfBirth">Birthday</label>
                    <input type="date" id="dateOfBirth" name="dateOfBirth" max="${new Date().toISOString().slice(0, 10)}" value="${value('dateOfBirth', dob)}" autocomplete="bday" required aria-describedby="birthday-help">
                    <small id="birthday-help" class="field-help">Your birthday is kept private on your account.</small></div>
                <div class="form-group"><label for="telephone">Telephone <span class="optional-label">Optional</span></label>
                    <input type="tel" id="telephone" name="telephone" maxlength="24" autocomplete="tel" value="${value('telephone', profile.telephone)}" placeholder="+94 7X XXX XXXX" aria-describedby="telephone-help">
                    <small id="telephone-help" class="field-help">Add a number only if you want the university to contact you.</small></div>
                <div class="form-group form-group-wide"><label for="emailShown">Email address</label>
                    <input type="email" id="emailShown" value="${escapeHtml(profile.university_email || '')}" disabled aria-describedby="email-help">
                    <small id="email-help" class="field-help">To change your email address, ask an administrator.</small></div>
            </div>
            </fieldset>
            <div class="settings-save-bar"><button type="submit">Save details</button><a href="/account/settings?tab=profile" class="dash-quick-btn settings-cancel">Cancel changes</a></div>
        </form>
        </section>
        <hr>
        <section class="settings-tab-panel" id="settings-panel-security" role="tabpanel" aria-labelledby="settings-tab-security" data-settings-panel="security" hidden>
        <div class="settings-panel-heading"><h3>Password &amp; security</h3></div>
        <p class="settings-section-help">Update your password regularly and review signed-in devices. Changing your password signs out every other device.</p>
        ${saved === 'password' ? notice('Password changed. Other devices were signed out.', 'ok') : ''}
        ${saved === 'devices' ? notice(`${deviceCount} other device session(s) signed out.`, 'ok') : ''}
        ${notice(passwordError, 'error')}
        <div class="signup-grid settings-security-grid">
        <form action="/account/settings" method="POST">
            <input type="hidden" name="section" value="password">
            <fieldset class="settings-fieldset">
                <legend>Update password</legend>
                <p class="settings-section-help">Use at least 8 characters. Never reuse your university password on another site.</p>
            <div class="signup-grid settings-form-grid">
                <div class="form-group form-group-wide"><label for="currentPassword">Current password</label>
                    <input type="password" id="currentPassword" name="currentPassword" autocomplete="current-password" maxlength="128" required aria-describedby="current-password-help">
                    <small id="current-password-help" class="field-help">Confirm your current password before choosing a new one.</small></div>
                <div class="form-group"><label for="newPassword">New password</label>
                    <input type="password" id="newPassword" name="password" autocomplete="new-password" minlength="8" maxlength="128" required aria-describedby="new-password-help">
                    <small id="new-password-help" class="field-help">Use 8–128 characters.</small></div>
                <div class="form-group"><label for="newPasswordConfirm">Repeat new password</label>
                    <input type="password" id="newPasswordConfirm" name="passwordConfirm" autocomplete="new-password" minlength="8" maxlength="128" required aria-describedby="confirm-password-help">
                    <small id="confirm-password-help" class="field-help">Re-enter the new password exactly.</small></div>
            </div>
            <button type="submit">Change password</button></fieldset>
        </form>
        <div>${renderRecoveryEmailForm({ current: profile.recovery_email || '', typed: recoveryError ? form?.recoveryEmail : undefined, error: recoveryError, saved: saved === 'recovery', escapeHtml })}</div></div>
        <fieldset class="settings-fieldset sessions-fieldset">
        <legend>Active sessions</legend>
        <p class="settings-section-help">Review where your account is signed in. Your current session is marked below. If you do not recognise a device, sign it out and change your password.</p>
        <div class="active-session-list">
            ${sessions.map(session => `<div class="active-session-row">
                <div class="session-device">
                    <span class="session-device-icon" aria-hidden="true">${session.is_current ? '✓' : '↗'}</span>
                    <span><strong>${session.is_current ? 'This device' : 'Other device'}</strong>
                    <small>${escapeHtml(session.user_agent || 'Unknown browser')} · Signed in ${escapeHtml(formatDashboardDate(session.created_at, true) || 'recently')}</small></span>
                </div>
                ${session.is_current ? '<span class="session-current">Current</span>' : `<form action="/account/settings" method="POST"><input type="hidden" name="section" value="logout-device"><input type="hidden" name="sessionToken" value="${escapeHtml(session.token_hash)}"><button type="submit" class="session-revoke-button">Sign out</button></form>`}
            </div>`).join('') || '<p class="auth-intro">No active sessions found.</p>'}
        </div>
        <form action="/account/settings" method="POST" class="session-management-form">
            <input type="hidden" name="section" value="logout-other-devices">
            <button type="submit" class="admin-secondary-button">Sign out all other devices</button>
        </form>
        <p class="trusted-device-note"><strong>Trusted devices:</strong> choose “Trust this device for 30 days” when signing in on a private device. Avoid it on shared computers.</p>
        </fieldset>
        </section>
        <hr>
        <section class="settings-tab-panel" id="settings-panel-danger" role="tabpanel" aria-labelledby="settings-tab-danger" data-settings-panel="danger" hidden>
        <div class="settings-panel-heading"><h3>Account controls</h3></div>
        <p class="settings-section-help">These actions affect access to your account. Review the details carefully before continuing.</p>
        ${notice(dangerError, 'error')}
        <fieldset class="settings-fieldset danger-fieldset signup-grid">
        <legend>Deactivate or delete my account</legend>
        <details class="danger-zone"${dangerKind === 'deactivate' ? ' open' : ''}>
            <summary>Take a break: deactivate my account<small class="field-help">Temporary pause. Your account can be restored.</small></summary>
            <p>You will be signed out on all devices and cannot use the library while the account is deactivated. Nothing is deleted: sign in again with your password any time and it is reactivated.</p>
            <form action="/account/settings" method="POST" onsubmit="return confirm('Deactivate your account and sign out?');">
                <input type="hidden" name="section" value="deactivate">
                <div class="form-group"><label for="deactivatePassword">Current password</label>
                    <input type="password" id="deactivatePassword" name="confirmPassword" autocomplete="current-password" maxlength="128" required></div>
                <button type="submit" class="danger-soft">Deactivate my account</button>
            </form>
        </details>
        <details class="danger-zone danger-zone-delete"${dangerKind === 'delete' ? ' open' : ''}>
            <summary>Delete my account permanently<small class="field-help">Permanent removal. This cannot be undone.</small></summary>
            <p><strong>This cannot be undone.</strong> Your profile and sign-in details are removed for good. You can create a new account later, but nothing from this one comes back.</p>
            <form action="/account/settings" method="POST" onsubmit="return confirm('Permanently delete your account? This cannot be undone.');">
                <input type="hidden" name="section" value="delete">
                <div class="form-group"><label for="deletePassword">Current password</label>
                    <input type="password" id="deletePassword" name="confirmPassword" autocomplete="current-password" maxlength="128" required></div>
                <div class="form-group"><label for="deleteConfirm">Type <strong>DELETE</strong> to confirm</label>
                    <input type="text" id="deleteConfirm" name="confirmText" autocomplete="off" maxlength="10" required></div>
                <button type="submit" class="danger-hard">Delete my account</button>
            </form>
        </details>
        </fieldset>
        </section>
    </section></main>
    </div>
    <footer.comp></footer.comp>
    <script src="/js/organization-selector.js" defer></script>
    <script>
        const settingsTabs = [...document.querySelectorAll('[data-settings-tab]')];
        const settingsPanels = [...document.querySelectorAll('[data-settings-panel]')];
        function activateSettingsTab(tab, moveFocus = false) {
            const name = tab.dataset.settingsTab;
            settingsTabs.forEach(item => {
                const active = item === tab;
                item.classList.toggle('is-active', active);
                item.setAttribute('aria-selected', String(active));
                item.tabIndex = active ? 0 : -1;
            });
            settingsPanels.forEach(panel => {
                const active = panel.dataset.settingsPanel === name;
                panel.classList.toggle('is-active', active);
                panel.hidden = !active;
            });
            if (moveFocus) tab.focus();
            if (tab.scrollIntoView) tab.scrollIntoView({ block: 'nearest', inline: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        }
        settingsTabs.forEach((tab, index) => {
            tab.addEventListener('click', () => activateSettingsTab(tab));
            tab.addEventListener('keydown', event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const nextIndex = event.key === 'Home' ? 0
                    : event.key === 'End' ? settingsTabs.length - 1
                    : (index + (event.key === 'ArrowRight' ? 1 : -1) + settingsTabs.length) % settingsTabs.length;
                activateSettingsTab(settingsTabs[nextIndex], true);
            });
        });
        const requestedTab = new URLSearchParams(window.location.search).get('tab');
        if (requestedTab) {
            const requested = settingsTabs.find(tab => tab.dataset.settingsTab === requestedTab);
            if (requested) activateSettingsTab(requested);
        }
        document.querySelectorAll('.settings-tab-panel form').forEach(form => {
            const fields = [...form.querySelectorAll('input, select')].filter(field => !field.disabled && field.type !== 'hidden');
            const newPassword = form.querySelector('#newPassword');
            const passwordConfirm = form.querySelector('#newPasswordConfirm');
            const syncPasswordMatch = () => {
                if (!newPassword || !passwordConfirm) return;
                passwordConfirm.setCustomValidity(
                    passwordConfirm.value && newPassword.value !== passwordConfirm.value
                        ? 'Passwords do not match.'
                        : ''
                );
            };
            const validateField = field => {
                syncPasswordMatch();
                const valid = field.checkValidity();
                field.classList.toggle('is-valid', valid && (field.value || field.type === 'date'));
                field.classList.toggle('is-invalid', !valid);
                field.setAttribute('aria-invalid', String(!valid));
            };
            fields.forEach(field => {
                field.addEventListener('blur', () => validateField(field));
                field.addEventListener('input', () => {
                    syncPasswordMatch();
                    if (field.classList.contains('is-invalid') || field.classList.contains('is-valid')) validateField(field);
                });
            });
            form.addEventListener('submit', event => {
                syncPasswordMatch();
                fields.forEach(validateField);
                if (!form.checkValidity()) {
                    event.preventDefault();
                    fields.filter(field => !field.checkValidity()).slice(0, 1).forEach(field => field.focus()); /* plain calls on purpose: this script reaches 2020 TV browsers as written */
                }
            });
        });
    </script>
    <script src="/js/category-icons.js" defer></script><script src="/js/portal-menu.js" defer></script><script src="/js/portal-drawer.js" defer></script><script src="/js/overview-hero.js" defer></script>
</body>
</html>`);
}

async function handleVerifyEmail(req, res, store) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (req.method === 'GET') {
        const token = req.query.token;
        if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
            return renderEmailVerificationPage(res, '', 'This verification link is invalid or has expired.');
        }
        const username = await store.getEmailVerificationUsername(token);
        if (!username) {
            return renderEmailVerificationPage(res, '', 'This verification link is invalid or has expired.');
        }
        return renderEmailVerificationPage(res, token);
    }
    if (req.method !== 'POST') return res.status(405).send('Method not allowed.');

    const token = req.body?.token;
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
        return renderEmailVerificationPage(res, '', 'This verification link is invalid or has expired.');
    }
    const username = await store.verifyEmail(token);
    if (!username) {
        return renderEmailVerificationPage(res, '', 'This verification link is invalid or has expired.');
    }
    return res.redirect(303, '/account/login?verified=success');
}

async function handleResendVerification(req, res, store) {
    if (req.method !== 'POST') return res.status(405).send('Method not allowed.');
    const username = normalizeUsername(req.body?.username);
    const genericMessage = 'If your account needs verification, a new link will be sent to its university email address.';
    if (!username) return renderEmailVerificationPage(res, '', genericMessage, true);

    try {
        const settings = await effectiveSettings(req, store);
        if (!settings.emailVerificationRequired) {
            return renderEmailVerificationPage(res, '', 'Email verification is not currently required. You can sign in with your username and password.');
        }
        const user = await store.findUser(username);
        if (user && user.emailVerified !== true && user.email) {
            await req.app.locals.mailService.prepare();
            const token = randomBytes(32).toString('base64url');
            if (await store.createEmailVerification(token, username, EMAIL_VERIFICATION_TTL_SECONDS)) {
                try {
                    await req.app.locals.mailService.sendEmailVerification(user.email, token);
                } catch (error) {
                    await store.deleteEmailVerification(token);
                    throw error;
                }
            }
        }
        return renderEmailVerificationPage(res, '', genericMessage, true);
    } catch (error) {
        if (error.code === 'PORTAL_EMAIL_NOT_CONFIGURED') {
            return renderEmailVerificationPage(res, '', 'Email verification is not configured right now. Please contact the site administrator.');
        }
        console.error('Email verification resend failed:', error.code || 'EMAIL_VERIFICATION_ERROR');
        return renderEmailVerificationPage(res, '', 'We could not send a verification link right now. Please try again later.');
    }
}

async function handleForgotPassword(req, res, store) {
    if (req.method === 'GET') return renderAuthPage(res, 'forgot');
    if (req.method !== 'POST') return res.status(405).send('Method not allowed.');

    const universityEmail = normalizeUniversityEmail(req.body?.universityEmail);
    if (!universityEmail) {
        return renderAuthPage(res, 'forgot', 'Enter a valid email address.');
    }

    try {
        await req.app.locals.mailService.prepare();
        const user = await store.findUserByUniversityEmail(universityEmail);
        if (user) {
            const token = randomBytes(32).toString('base64url');
            const created = await store.createPasswordReset(token, user.username, PASSWORD_RESET_TTL_SECONDS);
            if (created) {
                try {
                    await req.app.locals.mailService.sendPasswordReset(user.recovery_email || universityEmail, token, { recovery: Boolean(user.recovery_email) });
                } catch (error) {
                    await store.deletePasswordReset(token);
                    console.error('Password reset email delivery failed:', error.code || 'SMTP_ERROR');
                    return renderAuthPage(
                        res,
                        'forgot',
                        'We could not send a reset email right now. Please try again later or contact the project maintainer.'
                    );
                }
            }
        }

        return renderAuthPage(
            res,
            'forgot',
            'If an account uses that email, a password reset link will be sent. Check your inbox and spam folder.',
            'success'
        );
    } catch (error) {
        if (error.code === 'PORTAL_EMAIL_NOT_CONFIGURED') {
            return renderAuthPage(
                res,
                'forgot',
                'Password recovery is not set up yet. Please ask the site administrator to configure the email service.'
            );
        }
        console.error('Password recovery request failed:', error.code || 'DATABASE_ERROR');
        return renderAuthPage(res, 'forgot', 'Password recovery is temporarily unavailable. Please try again later.');
    }
}

async function handleResetPassword(req, res, store) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const token = req.method === 'POST' ? req.body?.token : req.query.token;
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
        return renderPasswordResetPage(res, '', 'This password reset link is invalid or has expired.');
    }

    if (req.method === 'GET') {
        const username = await store.getPasswordResetUsername(token);
        if (!username) {
            return renderPasswordResetPage(res, '', 'This password reset link is invalid or has expired.');
        }
        return renderPasswordResetPage(res, token);
    }
    if (req.method !== 'POST') return res.status(405).send('Method not allowed.');

    const password = req.body?.password;
    const passwordConfirm = req.body?.passwordConfirm;
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
        return renderPasswordResetPage(res, token, 'Password must be between 8 and 128 characters.');
    }
    if (password !== passwordConfirm) {
        return renderPasswordResetPage(res, token, 'Passwords do not match.');
    }
    // Cheap check first: do not spend CPU on scrypt for a token that does not exist or has expired.
    if (!await store.getPasswordResetUsername(token)) {
        return renderPasswordResetPage(res, '', 'This password reset link is invalid or has expired.');
    }

    const salt = randomBytes(16).toString('hex');
    const passwordHash = (await scrypt(password, salt, 64)).toString('hex');
    const updated = await store.updatePasswordFromReset(token, salt, passwordHash);
    if (!updated) {
        return renderPasswordResetPage(res, '', 'This password reset link is invalid or has expired.');
    }
    return res.redirect(303, '/account/login?reset=success');
}

// A blocked student asks the administrator to look at the block again. The password is asked again so nobody can write in another student's name.
async function handleAppeal(req, res, store) {
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).send('Method not allowed.');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'GET') return renderAppealPage(res, { username: normalizeUsername(req.query?.username) || '' });
    const username = normalizeUsername(req.body?.username) || '';
    const note = typeof req.body?.message === 'string' ? req.body.message : '';
    try {
        const user = username ? await store.findUser(username) : null;
        if (!user || !await verifyPassword(String(req.body?.password || ''), user)) {
            return renderAppealPage(res.status(401), { username, note, error: 'The username or password is not correct.' });
        }
        const result = await store.createAppeal(username, note);
        if (result.ok) return renderAppealPage(res, { username, sent: true });
        const reasons = {
            short: 'Please write a little more (at least 10 characters) so the administrator understands your request.',
            long: 'Please keep your message under 1000 characters.',
            pending: 'Your request has already been sent. The administrator will answer it; you do not need to send it again.',
            'not-blocked': 'This account is not blocked, so there is nothing to review. You can try to sign in.'
        };
        return renderAppealPage(res.status(result.reason === 'pending' || result.reason === 'not-blocked' ? 200 : 400), { username, note, error: reasons[result.reason] || reasons.short });
    } catch (error) {
        console.error('Block review request failed:', error);
        return renderAppealPage(res.status(503), { username, note, error: 'The request could not be sent right now. Please try again in a moment.' });
    }
}

function renderAppealPage(res, { username = '', note = '', error = '', sent = false }) {
    const body = sent
        ? `<p class="auth-message success" role="status">Your request was sent. The administrator will look at it and, if the block is lifted, you can sign in again.</p>`
        : `${error ? `<p class="auth-message" role="alert">${escapeHtml(error)}</p>` : ''}
        <p>Tell the administrator why the block should be looked at again. Confirm it is you with your password.</p>
        <form action="/account/appeal" method="POST" class="appeal-form">
            <label for="appealUsername">Username</label>
            <input id="appealUsername" name="username" value="${escapeHtml(username)}" maxlength="64" autocomplete="username" required>
            <label for="appealPassword">Password</label>
            <input id="appealPassword" name="password" type="password" autocomplete="current-password" required>
            <label for="appealMessage">Your message</label>
            <textarea id="appealMessage" name="message" rows="5" minlength="10" maxlength="1000" required>${escapeHtml(note)}</textarea>
            <button type="submit">Send request</button>
        </form>`;
    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${pageTitle('Ask for a review')}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <main class="auth-container"><section class="auth-card">
        <h2>Ask for a review</h2>
        ${body}
        <p class="auth-switch"><a href="/account/login">Back to log in</a></p>
    </section></main>
    <footer.comp></footer.comp>
</body>
</html>`);
}

async function handleLogout(req, res, store) {
    if (req.method === 'GET') {
        if (!await getSessionUsername(req, store)) return res.redirect(302, '/account/login');
        return res.send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${pageTitle('Log out')}</title></head>
<body><main><h1>Logout</h1><form action="/account/logout" method="POST"><button type="submit">Logout</button></form><a href="/account">Cancel</a></main></body></html>`);
    }
    if (req.method !== 'POST') return res.status(405).send('Method not allowed.');

    const token = getSessionToken(req);
    if (token) await store.deleteSession(token, 'student');
    res.setHeader('Set-Cookie', makeSessionCookie('', req, true));
    return res.redirect(303, '/account/login?loggedout=1');
}

function renderAuthPage(res, componentName, errorMessage = '', messageType = 'error', options = {}) {
    const errorMarkup = errorMessage
        ? `<p class="auth-message ${messageType === 'success' ? 'success' : ''}"${componentName === 'login' ? ' data-login-feedback' : ''} role="${messageType === 'success' ? 'status' : 'alert'}">${escapeHtml(errorMessage)}</p>`
        : '';
    const resendMarkup = componentName === 'login' && options.allowResend
        ? `<form class="verification-resend" action="/account/resend-verification" method="POST">
            <input type="hidden" name="username" value="${escapeHtml(options.username)}">
            <button type="submit">Resend verification email</button>
        </form>`
        : '';
    const appealMarkup = componentName === 'login' && options.appealUsername
        ? `<p class="verification-resend auth-appeal-link" style="margin:-4px 0 14px;font-weight:700"><a href="/account/appeal?username=${encodeURIComponent(options.appealUsername)}">Ask for a review of this block</a></p>`
        : '';
    const loginScript = componentName === 'login'
        ? `<script>${options.loggedOut ? `try { Object.keys(sessionStorage).filter(key => key.startsWith('ullms-')).forEach(key => sessionStorage.removeItem(key)); localStorage.setItem('ullms-logout', String(Date.now())); } catch (error) { console.error('Session cache cleanup failed:', error); }` : ''}
        document.addEventListener('submit', async event => {
            const form = event.target.closest('.auth-card form[action="/account/login"], .auth-card form[action="/account/resend-verification"]');
            if (!form) return;
            event.preventDefault();
            if (form.action.endsWith('/account/login') && new URLSearchParams(window.location.search).get('next') === '/team/representative') {
                form.action = '/account/login?next=%2Fteam%2Frepresentative';
            }
            const button = form.querySelector('button[type="submit"], button:not([type])');
            const originalLabel = (button && button.textContent) || '';
            if (button) {
                button.disabled = true;
                button.textContent = form.action.endsWith('/resend-verification') ? 'Sending…' : 'Signing in…';
            }
            try {
                const response = await fetch(form.action, {
                    method: 'POST',
                    body: new URLSearchParams(new FormData(form)),
                    credentials: 'same-origin',
                    headers: { Accept: 'text/html' }
                });
                if (response.redirected) {
                    window.location.assign(response.url);
                    return;
                }
                const html = await response.text();
                const resultPage = new DOMParser().parseFromString(html, 'text/html');
                const resultMessage = resultPage.querySelector('.auth-message');
                let message = document.querySelector('.auth-message[data-login-feedback]');
                if (!message) {
                    message = document.createElement('p');
                    message.className = 'auth-message';
                    message.dataset.loginFeedback = 'true';
                    message.setAttribute('role', 'alert');
                    form.closest('.auth-card').prepend(message);
                }
                if (resultMessage) {
                    message.textContent = resultMessage.textContent;
                    message.classList.toggle('success', resultMessage.classList.contains('success'));
                    message.setAttribute('role', resultMessage.classList.contains('success') ? 'status' : 'alert');
                } else if (!response.ok) {
                    message.textContent = 'The login service is temporarily unavailable. Please try again.';
                    message.classList.remove('success');
                    message.setAttribute('role', 'alert');
                } else {
                    message.textContent = 'We could not complete that request. Please try again.';
                    message.classList.remove('success');
                    message.setAttribute('role', 'alert');
                }

                const appealResult = resultPage.querySelector('.auth-appeal-link a');
                document.querySelectorAll('.auth-appeal-link').forEach(node => node.remove());
                if (appealResult) {
                    const appealNote = document.createElement('p');
                    appealNote.className = 'verification-resend auth-appeal-link';
                    appealNote.style.cssText = 'margin:-4px 0 14px;font-weight:700';
                    const appealAnchor = document.createElement('a');
                    appealAnchor.href = appealResult.getAttribute('href');
                    appealAnchor.textContent = appealResult.textContent;
                    appealNote.append(appealAnchor);
                    message.after(appealNote);
                }
                const resendResult = resultPage.querySelector('form[action="/account/resend-verification"]');
                if (resendResult && !document.querySelector('.verification-resend')) {
                    const resendForm = document.createElement('form');
                    resendForm.className = 'verification-resend';
                    resendForm.action = '/account/resend-verification';
                    resendForm.method = 'POST';
                    const username = document.createElement('input');
                    username.type = 'hidden';
                    username.name = 'username';
                    username.value = (resendResult.querySelector('[name="username"]') || {}).value || '';
                    const resendButton = document.createElement('button');
                    resendButton.type = 'submit';
                    resendButton.textContent = 'Resend verification email';
                    resendForm.append(username, resendButton);
                    form.closest('.auth-card').append(resendForm);
                }
            } catch (error) {
                const message = document.querySelector('.auth-message[data-login-feedback]') || document.createElement('p');
                message.className = 'auth-message';
                message.dataset.loginFeedback = 'true';
                message.setAttribute('role', 'alert');
                message.textContent = 'The login service could not be reached. Check your connection and try again.';
                if (!message.isConnected) form.closest('.auth-card').prepend(message);
                console.error('Login request failed:', error);
            } finally {
                if (button && button.isConnected) {
                    button.disabled = false;
                    button.textContent = originalLabel;
                }
            }
        });
    </script>`
        : '';
    const formMarkup = componentName === 'login'
        ? `<login.comp></login.comp>`
        : componentName === 'signup'
            ? fillEmailHelp(`<signup.comp></signup.comp>`, res.locals?.emailNoticeMode)
            : `<forgot.comp></forgot.comp>`;
    const title = componentName === 'login'
        ? 'Log in'
        : componentName === 'signup'
            ? 'Sign up'
            : 'Password recovery';
    const isStudentAuthPage = ['login', 'signup'].includes(componentName);
    const authHeading = componentName === 'signup' ? 'Your next chapter starts here.' : 'Good to have you back.';
    const authDescription = componentName === 'signup'
        ? 'One account brings your university learning resources together, so you can spend less time searching and more time learning.'
        : 'Pick up where you left off. Your courses, lecture links and study resources are ready when you are.';

    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${pageTitle(title)}</title>
    ${isStudentAuthPage ? '<meta name="theme-color" content="#111a2c"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;600;700&display=swap" rel="stylesheet">' : ''}
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet"><link href="/css/degree.css" rel="stylesheet">${componentName === 'signup' ? '<link href="/css/signup-email-hint.css" rel="stylesheet">' : ''}
</head>
<body class="${isStudentAuthPage ? `student-auth-page student-auth-${componentName}` : ''}">
    <nav.comp></nav.comp>
    ${isStudentAuthPage ? `<main class="student-auth-layout">
        <aside class="student-auth-story" aria-label="About the student learning hub">
            <div class="student-auth-story-top"><a href="/" class="student-auth-brand"><span class="student-auth-brand-mark" aria-hidden="true">U</span><span>ULLMS <small>LEARNING LINKS</small></span></a><span class="student-auth-pill"><i></i> YOUR CAMPUS, CONNECTED</span></div>
            <div class="student-auth-story-copy"><span class="student-auth-kicker">${componentName === 'signup' ? 'A FRESH START FOR YOUR STUDIES' : 'YOUR STUDY SPACE IS WAITING'}</span><h1>${authHeading}</h1><p>${authDescription}</p>
                <ul class="student-auth-benefits">
                    <li><span aria-hidden="true">↗</span><span><strong>Find it faster</strong><small>Explore resources for your courses and semester.</small></span></li>
                    <li><span aria-hidden="true">▤</span><span><strong>Keep it together</strong><small>Lecture videos, notes and past papers in one place.</small></span></li>
                    <li><span aria-hidden="true">◎</span><span><strong>Made for your campus</strong><small>Choose your university, faculty and department.</small></span></li>
                </ul>
            </div>
            <div class="student-auth-graphic" aria-hidden="true">
                <div class="student-auth-orbit orbit-one"></div><div class="student-auth-orbit orbit-two"></div>
                <div class="student-auth-book book-back"></div><div class="student-auth-book book-front"><span></span><i></i><i></i><i></i></div>
                <span class="student-auth-star star-one">✳</span><span class="student-auth-star star-two">✦</span><span class="student-auth-dot dot-one"></span><span class="student-auth-dot dot-two"></span>
            </div>
            <p class="student-auth-story-footer">A little more focus. A lot less searching.</p>
        </aside>
        <section class="student-auth-form-side" aria-label="${componentName === 'signup' ? 'Create a student account' : 'Student sign in'}">
            <div class="auth-card student-auth-card${componentName === 'signup' ? ' signup-card' : ''}">
                <div class="student-auth-card-brand"><span class="student-auth-brand-mark" aria-hidden="true">U</span><span>ULLMS <small>LEARNING LINKS</small></span></div>
                <p class="student-auth-form-kicker">${componentName === 'signup' ? 'JOIN YOUR LEARNING COMMUNITY' : 'STUDENT ACCOUNT'}</p>
                ${errorMarkup}${appealMarkup}
                ${formMarkup}
                ${resendMarkup}
                <p class="student-auth-privacy"><span aria-hidden="true">◆</span> Your account details are protected and used to personalise your learning space.</p>
                <a class="student-auth-home" href="/">← Back to the learning hub</a>
            </div>
        </section>
    </main>` : `<main class="auth-container"><section class="auth-card">
        ${errorMarkup}
        ${formMarkup}
        ${resendMarkup}
    </section></main>`}
    <footer.comp></footer.comp>
    ${loginScript}
</body>
</html>`);
}

function renderEmailVerificationPage(res, token = '', message = '', isSuccess = false) {
    const messageMarkup = message
        ? `<p class="auth-message${isSuccess ? ' success' : ''}" role="${isSuccess ? 'status' : 'alert'}">${escapeHtml(message)}</p>`
        : '';
    const formMarkup = token
        ? `<form action="/account/verify-email" method="POST">
            <input type="hidden" name="token" value="${escapeHtml(token)}">
            <button type="submit">Verify email address</button>
        </form>`
        : '';
    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${pageTitle('Email verification')}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <main class="auth-container"><section class="auth-card">
        <h2>Verify your email</h2>
        ${messageMarkup}
        ${formMarkup}
        <p class="auth-switch"><a href="/account/login">Back to log in</a></p>
    </section></main>
    <footer.comp></footer.comp>
</body>
</html>`);
}

function renderPasswordResetPage(res, token, message = '') {
    const messageMarkup = message
        ? `<p class="auth-message" role="alert">${escapeHtml(message)}</p>`
        : '';
    const formMarkup = token
        ? `<form action="/account/reset-password" method="POST">
            <input type="hidden" name="token" value="${escapeHtml(token)}">
            <div class="form-group">
                <label for="password">New password</label>
                <input type="password" id="password" name="password" minlength="8" maxlength="128" autocomplete="new-password" required>
            </div>
            <div class="form-group">
                <label for="passwordConfirm">Confirm new password</label>
                <input type="password" id="passwordConfirm" name="passwordConfirm" minlength="8" maxlength="128" autocomplete="new-password" required>
            </div>
            <button type="submit">Update password</button>
        </form>`
        : '';

    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${pageTitle('Reset password')}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <main class="auth-container"><section class="auth-card">
        <h2>Choose a new password</h2>
        ${messageMarkup}
        ${formMarkup}
        <p class="auth-switch"><a href="/account/login">Back to log in</a></p>
    </section></main>
    <footer.comp></footer.comp>
</body>
</html>`);
}

function renderProfileCompletionPage(res, message = '', profile = null) {
    if (profile?.organization_request_status === 'pending') {
        return res.send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${pageTitle('Organization verification pending')}</title><link href="/css/global.css" rel="stylesheet"><link href="/css/account.css" rel="stylesheet"></head>
<body>
    <nav.comp></nav.comp>
    <main class="auth-container"><section class="auth-card">
        <p class="account-eyebrow">ADMIN REVIEW IN PROGRESS</p>
        <h2>Your campus details are being checked</h2>
        <p class="auth-intro">Your account is created, but the learning library will unlock after an admin verifies this campus, faculty, and department. This helps keep campus names consistent for all students.</p>
        <div class="organization-pending-summary">
            <strong>${escapeHtml(profile.university_name || profile.university || '')}</strong>
            <span>${escapeHtml(profile.faculty || '')} → ${escapeHtml(profile.department || '')}</span>
        </div>
        <form class="completion-logout" action="/account/logout" method="POST"><button class="completion-logout-button" type="submit">Log out</button></form>
    </section></main>
    <footer.comp></footer.comp>
</body>
</html>`);
    }

    if (profile?.organization_request_status === 'rejected' && !message) {
        message = 'The admin could not verify the submitted campus details. Please select an existing option or correct the details and submit them again.';
    }
    const messageMarkup = message
        ? `<p class="auth-message" role="alert">${escapeHtml(message)}</p>`
        : '';
    const semesterOptions = studentSemesterOptions('');

    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${pageTitle('Complete student profile')}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet"><link href="/css/degree.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <main class="auth-container"><section class="auth-card signup-card completion-card">
        <p class="account-eyebrow">ONE-TIME PROFILE UPDATE</p>
        <h2>Complete your student profile</h2>
        <p class="auth-intro">We have updated student registration. Add these details and accept the current Terms and Conditions to continue to your learning library. Your telephone number is optional.</p>
        ${messageMarkup}
        <form action="/account/complete-profile" method="POST">
            <div class="signup-grid">
                <div class="form-group">
                    <label for="universityIndexNo">University index number</label>
                    <input type="text" id="universityIndexNo" name="universityIndexNo" minlength="3" maxlength="32" placeholder="e.g. 2024/ICT/001" autocomplete="off" required>
                </div>
                <fieldset class="organization-selectors" data-organization-form>
                    <legend>University / campus → faculty → department</legend>
                    <div class="form-group">
                        <label for="universityId">University / campus</label>
                        <select id="universityId" name="universityId" required disabled>
                            <option value="">Loading campuses...</option>
                        </select>
                        <input id="universityName" name="universityName" maxlength="100" placeholder="Enter campus name" hidden disabled>
                    </div>
                    <div class="form-group">
                        <label for="facultyId">Faculty</label>
                        <select id="facultyId" name="facultyId" required disabled>
                            <option value="">Choose your campus first</option>
                        </select>
                        <input id="facultyName" name="facultyName" maxlength="100" placeholder="Enter faculty name" hidden disabled>
                    </div>
                    <div class="form-group">
                        <label for="departmentId">Department</label>
                        <select id="departmentId" name="departmentId" required disabled>
                            <option value="">Choose your faculty first</option>
                        </select>
                        <input id="departmentName" name="departmentName" maxlength="100" placeholder="Enter department name" hidden disabled>
                    </div>
                    ${degreeCourseField()}
                    <small data-organization-status aria-live="polite" hidden></small>
                </fieldset>
                <div class="form-group">
                    <label for="currentSemester">Current semester</label>
                    <select id="currentSemester" name="currentSemester" required>
                        <option value="" selected disabled>Choose your semester</option>
                        ${semesterOptions}
                    </select>
                </div>
                ${campusRegistrationField('', escapeHtml)}
                <div class="form-group">
                    <label for="gender">Gender</label>
                    <select id="gender" name="gender" required>
                        <option value="" selected disabled>Choose an option</option>
                        <option value="female">Female</option>
                        <option value="male">Male</option>
                        <option value="other">Other</option>
                        <option value="prefer_not_to_say">Prefer not to say</option>
                    </select>
                </div>
                <div class="form-group">
                    <label for="dateOfBirth">Birthday</label>
                    <input type="date" id="dateOfBirth" name="dateOfBirth" max="${new Date().toISOString().slice(0, 10)}" autocomplete="bday" required>
                </div>
                <div class="form-group">
                    <label for="telephone">Telephone <span class="optional-label">Optional</span></label>
                    <input type="tel" id="telephone" name="telephone" maxlength="24" placeholder="+94 7X XXX XXXX" autocomplete="tel">
                </div>
                <div class="form-group form-group-wide">
                    <label for="universityEmail">Email address</label>
                    <input type="email" id="universityEmail" name="universityEmail" maxlength="254" placeholder="you@example.com" autocomplete="email" required>
                </div>
            </div>
            <label class="terms-consent">
                <input type="checkbox" name="termsAccepted" value="yes" required>
                <span>I agree to the <a href="/terms" target="_blank" rel="noopener noreferrer">Terms and Conditions</a> and confirm that I have read the <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Notice</a>.</span>
            </label>
            <button type="submit">Save details and continue</button>
        </form>
        <form class="completion-logout" action="/account/logout" method="POST"><button class="completion-logout-button" type="submit">Log out instead</button></form>
    </section></main>
    <footer.comp></footer.comp>
    <script src="/js/organization-selector.js" defer></script>
</body>
</html>`);
}

function escapeHtml(value) {
    return value.replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[character]);
}

class content {
    static getPageHeader(pageClass) {
        const headers = {
            lectureVideo: '<h2>Lecture videos</h2><p>Watch lectures and playlists for your programme here.</p>',
            pastPaper: '<h2>Past papers</h2><p>Browse past examination papers and answers here.</p>',
            lecturePresenNote: '<h2>Presentations and notes</h2><p>Find lecture notes and presentation slides here.</p>',
            shortNote: '<h2>Short notes</h2><p>Review concise notes to support your exam preparation.</p>',
            studentHandbook: '<h2>Student handbook</h2><p>Find the student handbook and academic guidance documents here.</p>',
            otherDocuments: '<h2>Other documents</h2><p>Browse other documents related to your studies here.</p>',
            degreeHandbook: '<h2>Degree handbook</h2><p>Find the handbook of your degree programme here.</p>',
            timetable: '<h2>Timetable</h2><p>Find your semester and year timetables here.</p>'
        };
        return headers[pageClass] || '<h2>Welcome!</h2><p>Choose a collection from the menu.</p>';
    }

    static renderSemesterTabs(semNumber, pageClass, lastSemester = 8, termLabel = 'Semester') {
        let html = '<section class="semester-tabs">';
        html += '<div class="semester-tabs-heading"><div><p class="control-eyebrow">YOUR STUDY PLAN</p><h3>Choose a period:</h3></div><p>Switch instantly without reloading the library.</p></div>';
        html += '<div class="semester-tabs-list">';
        // Pre-academic and Common come first, then the periods in this student's configured degree plan.
        const periods = [PERIOD_PRE, PERIOD_COMMON, ...Array.from({ length: lastSemester }, (_, index) => semesterCode(index + 1))];
        for (const i of periods) {
            const isActive = String(semNumber) === String(i);
            const name = i === PERIOD_COMMON ? 'Common' : i === PERIOD_PRE ? 'Pre-academic' : escapeHtml(periodLabel(i, termLabel));
            html += `<a href="/account/learn?class=${encodeURIComponent(pageClass)}&amp;semNumber=${i}" data-semester="${i}" class="semester-tab${isActive ? ' active' : ''}"${isActive ? ' aria-current="page"' : ''}>${name}</a>`;
        }

        return `${html}</div></section>`;
    }

    static serializeForScript(value) {
        return JSON.stringify(value)
            .replace(/</g, '\\u003c')
            .replace(/>/g, '\\u003e')
            .replace(/&/g, '\\u0026')
            .replace(/\u2028/g, '\\u2028')
            .replace(/\u2029/g, '\\u2029');
    }

    static getButtonStyle(type) {
        switch (type) {
            case 'yt': return 'btn-yt';
            case 'telegram': return 'btn-telegram';
            case 'drive': return 'btn-drive';
            case 'whatsapp': return 'btn-whatsapp';
            default: return 'btn-default';
        }
    }

    static getDatabase(store, departmentId, degreeCourseId = null) {
        return getLibraryDatabase(store, departmentId, degreeCourseId);
    }

    static renderSubjectsContent(db, pageClass, semNumber) {
        const subjects = db[pageClass]?.[semNumber] || [];

        if (subjects.length === 0) {
            return `<div class="empty-state">
                <p>No resources have been added for this semester yet.</p>
            </div>`;
        }

        let html = `<h2 class="subject-list-title">${escapeHtml(periodLabel(semNumber))} subjects</h2><section class="subject-grid" aria-label="Learning resources">`;
        subjects.forEach(sub => {
            html += `<div class="subject-card"><h4>${escapeHtml(String(sub.title || ''))}</h4><div class="btn-group">`;
            if (Array.isArray(sub.links)) {
                sub.links.forEach(link => {
                    const url = safeHttpsUrl(link.url);
                    if (url) {
                        html += `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="btn ${this.getButtonStyle(link.type)}">${escapeHtml(String(link.label || 'Link'))}</a>`;
                    }
                });
            }
            html += '</div></div>';
        });
        return `${html}</section><p id="noSearchResults" class="empty-state search-empty" hidden>No subjects match your search. Try another word.</p>`;
    }
}

function safeHttpsUrl(value) {
    if (typeof value !== 'string') return null;
    try {
        const url = new URL(value);
        return url.protocol === 'https:' ? url.toString() : null;
    } catch {
        return null;
    }
}
