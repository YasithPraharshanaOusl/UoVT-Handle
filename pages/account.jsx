import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const SESSION_TTL_SECONDS = 86400;
const PASSWORD_RESET_TTL_SECONDS = 1800;
const EMAIL_VERIFICATION_TTL_SECONDS = 86400;
const TERMS_VERSION = '2026-10-29';
const GENDER_OPTIONS = ['female', 'male', 'other', 'prefer_not_to_say'];
const DEFAULT_RESOURCE_CATEGORIES = [
    { slug: 'lectureVideo', label: 'Lecture videos', icon: '▶' },
    { slug: 'pastPaper', label: 'Past papers', icon: '▤' },
    { slug: 'lecturePresenNote', label: 'Lecture notes', icon: '▧' },
    { slug: 'shortNote', label: 'Short notes', icon: '▤' }
];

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
        if (action === 'logout') return await handleLogout(req, res, store);
        if (action !== 'learn') return res.status(404).send('Account page not found.');

        res.setHeader('Cache-Control', 'no-store');
        const username = await getSessionUsername(req, store);
        if (!username) {
            return res.redirect(302, '/account/login');
        }
        const studentProfile = await store.getStudentProfile(username);
        if (!isStudentProfileComplete(studentProfile)) {
            return res.redirect(302, '/account/complete-profile');
        }

        const categories = typeof store.getResourceCategories === 'function'
            ? await store.getResourceCategories()
            : DEFAULT_RESOURCE_CATEGORIES;
        const categoryBySlug = new Map(categories.map(category => [category.slug, category]));
        const pageClass = categoryBySlug.has(req.query.class) ? req.query.class : categories[0]?.slug || 'lectureVideo';
        const semNumber = /^[1-8]$/.test(String(req.query.semNumber || '1'))
            ? String(req.query.semNumber || '1')
            : '1';
        const dbData = await content.getDatabase(store, studentProfile.department_id);
        const pins = typeof store.getStudentPins === 'function'
            ? await store.getStudentPins(username, studentProfile.department_id)
            : [];
        const announcements = typeof store.getStudentAnnouncements === 'function'
            ? await store.getStudentAnnouncements(username)
            : [];
        const appVersion = req.app.locals.appVersion || 'dev';

        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>UOVt Handle - Learning Portal</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <div class="main-layout">
        ${renderStudentSidebar({ active: pageClass, semester: semNumber, categories, pins })}
        <main class="content portal-content">
            <section class="account-hero">
                <p class="account-eyebrow">UoVT STUDENT LEARNING PORTAL</p>
                <h1>Learning library</h1>
                <p>Choose a collection and semester to explore your study resources.</p>
            </section>
            ${renderAnnouncementBanner(announcements)}
            <div class="content-heading" aria-live="polite">
                ${content.getPageHeader(pageClass)}
            </div>
            ${content.renderSemesterTabs(semNumber, pageClass)}
            <section class="resource-tools" aria-label="Search resources">
                <label for="resourceSearch">Find a subject
                    <input id="resourceSearch" type="search" placeholder="Search subjects..." autocomplete="off">
                </label>
                <p id="resourceCount" aria-live="polite"></p>
            </section>
            <div id="resourceResults" aria-live="polite"></div>
        </main>
    </div>
    <footer.comp></footer.comp>
    <script>
        const portalCacheKey = 'uovt-library-v3-' + ${JSON.stringify(String(appVersion))} + '-' + ${JSON.stringify(studentProfile.username || username)};
        let portalData = ${content.serializeForScript(dbData)};
        try {
            const cached = sessionStorage.getItem(portalCacheKey);
            if (cached) portalData = JSON.parse(cached);
            else sessionStorage.setItem(portalCacheKey, JSON.stringify(portalData));
        } catch (error) {
            console.error('Learning library cache unavailable:', error);
        }
        window.addEventListener('storage', event => {
            if (event.key !== 'uovt-logout') return;
            try {
                Object.keys(sessionStorage).filter(key => key.startsWith('uovt-')).forEach(key => sessionStorage.removeItem(key));
            } catch (error) {
                console.error('Cross-tab session cache cleanup failed:', error);
            }
            window.location.assign('/account/login');
        });
        const headingMarkup = ${JSON.stringify(Object.fromEntries(
            categories.map(category => [category.slug, `<h2>${escapeHtml(category.label)}</h2><p>Browse your ${escapeHtml(category.label.toLowerCase())} in one place.</p>`])
        ))};
        const allowedCategories = new Set(Object.keys(headingMarkup));
        const searchInput = document.getElementById('resourceSearch');
        const resultCount = document.getElementById('resourceCount');
        const results = document.getElementById('resourceResults');
        const state = {
            category: ${JSON.stringify(pageClass)},
            semester: ${JSON.stringify(semNumber)}
        };
        const pinnedIds = new Set(${JSON.stringify(pins.map(pin => Number(pin.resource_id)))});
        const categoryLinks = [...document.querySelectorAll('[data-category]')];
        const semesterLinks = [...document.querySelectorAll('[data-semester]')];

        function resourceButtonStyle(type) {
            return ({
                yt: 'btn-yt',
                telegram: 'btn-telegram',
                drive: 'btn-drive',
                whatsapp: 'btn-whatsapp'
            })[type] || 'btn-default';
        }

        function isSafeResourceUrl(value) {
            try {
                return new URL(value).protocol === 'https:';
            } catch {
                return false;
            }
        }

        function renderResources() {
            const query = searchInput.value.trim().toLocaleLowerCase();
            const subjects = portalData[state.category]?.[state.semester] || [];
            const matchingSubjects = subjects.filter(subject =>
                [subject.title, ...(subject.links || []).map(link => link.label)]
                    .join(' ')
                    .toLocaleLowerCase()
                    .includes(query)
            );
            const title = document.createElement('h2');
            title.className = 'subject-list-title';
            title.textContent = 'Semester ' + state.semester + ' subjects';
            results.replaceChildren(title);

            if (!subjects.length) {
                const empty = document.createElement('div');
                empty.className = 'empty-state library-empty-state';
                empty.textContent = 'No resources have been added for this semester yet.';
                results.append(empty);
            } else if (!matchingSubjects.length) {
                const empty = document.createElement('div');
                empty.className = 'empty-state library-empty-state';
                empty.textContent = 'No subjects match your search. Try another word.';
                results.append(empty);
            } else {
                const grid = document.createElement('section');
                grid.className = 'subject-grid';
                grid.setAttribute('aria-label', 'Learning resources');
                for (const subject of matchingSubjects) {
                    const card = document.createElement('article');
                    card.className = 'subject-card';
                    const heading = document.createElement('h3');
                    heading.textContent = subject.title || 'Untitled subject';
                    card.append(heading);
                    const links = document.createElement('div');
                    links.className = 'btn-group';
                    for (const link of subject.links || []) {
                        if (!isSafeResourceUrl(link.url)) continue;
                        const anchor = document.createElement('a');
                        anchor.href = link.url;
                        anchor.target = '_blank';
                        anchor.rel = 'noopener noreferrer';
                        anchor.className = 'btn ' + resourceButtonStyle(link.type);
                        anchor.textContent = link.label || 'Open resource';
                        anchor.addEventListener('click', () => {
                            fetch('/api/resource-click', {
                                method: 'POST',
                                credentials: 'same-origin',
                                keepalive: true,
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ resourceId: link.id })
                            }).catch(() => {});
                        });
                        links.append(anchor);
                        if (link.id) {
                            const pinButton = document.createElement('button');
                            pinButton.type = 'button';
                            pinButton.className = 'resource-pin' + (pinnedIds.has(Number(link.id)) ? ' is-pinned' : '');
                            pinButton.textContent = pinnedIds.has(Number(link.id)) ? '★ Pinned' : '☆ Pin';
                            pinButton.setAttribute('aria-pressed', String(pinnedIds.has(Number(link.id))));
                            pinButton.addEventListener('click', async () => {
                                const shouldPin = !pinnedIds.has(Number(link.id));
                                pinButton.disabled = true;
                                try {
                                    const response = await fetch('/api/student-pins', {
                                        method: shouldPin ? 'POST' : 'DELETE',
                                        credentials: 'same-origin',
                                        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                                        body: JSON.stringify({ resourceId: link.id })
                                    });
                                    const result = await response.json();
                                    if (!response.ok) throw new Error(result.error || 'Pin update failed.');
                                    if (shouldPin) pinnedIds.add(Number(link.id));
                                    else pinnedIds.delete(Number(link.id));
                                    pinButton.classList.toggle('is-pinned', shouldPin);
                                    pinButton.textContent = shouldPin ? '★ Pinned' : '☆ Pin';
                                    pinButton.setAttribute('aria-pressed', String(shouldPin));
                                } catch (error) {
                                    pinButton.title = error.message;
                                } finally {
                                    pinButton.disabled = false;
                                }
                            });
                            links.append(pinButton);
                            const feedback = document.createElement('span');
                            feedback.className = 'resource-feedback';
                            feedback.innerHTML = '<button type="button" data-helpful="true" aria-label="Mark helpful">👍</button><button type="button" data-helpful="false" aria-label="Mark not helpful">👎</button><small>Helpful?</small>';
                            feedback.querySelectorAll('button').forEach(button => button.addEventListener('click', async () => {
                                button.disabled = true;
                                try {
                                    const response = await fetch('/api/resource-rating', {
                                        method: 'POST', credentials: 'same-origin',
                                        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                                        body: JSON.stringify({ resourceId: link.id, helpful: button.dataset.helpful })
                                    });
                                    if (!response.ok) throw new Error('Feedback could not be saved.');
                                    feedback.classList.add('is-saved');
                                    feedback.querySelector('small').textContent = 'Thanks for your feedback';
                                } catch (error) {
                                    feedback.querySelector('small').textContent = error.message;
                                } finally {
                                    feedback.querySelectorAll('button').forEach(item => item.disabled = false);
                                }
                            }));
                            card.append(feedback);
                        }
                    }
                    card.append(links);
                    grid.append(card);
                }
                results.append(grid);
            }

            resultCount.textContent = matchingSubjects.length
                + (matchingSubjects.length === 1 ? ' subject' : ' subjects');
        }

        function renderSelection(updateUrl = true) {
            document.querySelector('.content-heading').innerHTML = headingMarkup[state.category];
            categoryLinks.forEach(link => {
                const selected = link.dataset.category === state.category;
                link.classList.toggle('active', selected);
                if (selected) link.setAttribute('aria-current', 'page');
                else link.removeAttribute('aria-current');
                link.href = '/account/learn?class=' + encodeURIComponent(link.dataset.category) + '&semNumber=' + state.semester;
            });
            semesterLinks.forEach(link => {
                const selected = link.dataset.semester === state.semester;
                link.classList.toggle('active', selected);
                if (selected) link.setAttribute('aria-current', 'page');
                else link.removeAttribute('aria-current');
                link.href = '/account/learn?class=' + encodeURIComponent(state.category) + '&semNumber=' + link.dataset.semester;
            });
            renderResources();
            if (updateUrl) {
                const url = new URL(window.location.href);
                url.searchParams.set('class', state.category);
                url.searchParams.set('semNumber', state.semester);
                window.history.pushState({ ...state }, '', url);
            }
        }

        categoryLinks.forEach(link => link.addEventListener('click', event => {
            event.preventDefault();
            state.category = link.dataset.category;
            renderSelection();
        }));
        semesterLinks.forEach(link => link.addEventListener('click', event => {
            event.preventDefault();
            state.semester = link.dataset.semester;
            renderSelection();
        }));
        searchInput.addEventListener('input', renderResources);
        window.addEventListener('popstate', () => {
            const url = new URL(window.location.href);
            const category = url.searchParams.get('class');
            const semester = url.searchParams.get('semNumber');
            if (allowedCategories.has(category)) state.category = category;
            if (/^[1-8]$/.test(semester || '')) state.semester = semester;
            renderSelection(false);
        });
        renderSelection(false);
    </script>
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

function isDatabaseCertificateError(error) {
    return ['SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'DEPTH_ZERO_SELF_SIGNED_CERT']
        .includes(error.code);
}

function renderDatabaseSetupMessage(res) {
    return res.status(503).send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Setup needed - UoVT Student Learning Space Handle</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet">
</head>
<body>
    <main class="setup-message">
        <p class="account-eyebrow">ONE-TIME WEBSITE SETUP</p>
        <h1>Student accounts are not connected yet.</h1>
        <p>The website admin needs to add the Supabase database connection string before students can sign up or log in.</p>
        <ol>
            <li>In Supabase, open <strong>Project Settings → Database</strong> and copy the PostgreSQL connection string.</li>
            <li>Add it as <code>SUPABASE_DB_CONNECTION_STRING</code> in the local <code>.env.local</code> file or the deployment's environment variables.</li>
            <li>Run the SQL in <code>supabase/schema.sql</code> in Supabase's SQL Editor, then restart or redeploy the website.</li>
        </ol>
        <p class="setup-note">Keep the connection string private. Never paste it into a public chat, website form, or browser code.</p>
        <a class="setup-home-link" href="/">Go back to the home page</a>
    </main>
</body>
</html>`);
}

function renderDatabaseCertificateMessage(res) {
    return res.status(503).send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Database certificate setup - UoVT Student Learning Space Handle</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet">
</head>
<body>
    <main class="setup-message">
        <p class="account-eyebrow">DATABASE CONNECTION CHECK</p>
        <h1>The Supabase connection certificate needs setting up.</h1>
        <p>The website has a database connection string, but Node.js cannot verify the certificate Supabase presented. The connection is kept secure; certificate verification has not been disabled.</p>
        <ol>
            <li>In Supabase, open <strong>Project Settings → Database → SSL Configuration</strong> and download the database CA certificate.</li>
            <li>Add the certificate's PEM text, base64 text, or private file path as <code>SUPABASE_DB_CA_CERT</code> in <code>.env.local</code>, then restart the website.</li>
        </ol>
        <p class="setup-note">For deployment, set <code>SUPABASE_DB_CA_CERT</code> to the certificate's PEM or base64 text in the host's private environment variables. Do not turn off certificate verification.</p>
        <a class="setup-home-link" href="/">Go back to the home page</a>
    </main>
</body>
</html>`);
}

const LOGIN_MAX_ATTEMPTS = Math.min(Math.max(Number(process.env.LOGIN_MAX_ATTEMPTS) || 5, 3), 20);
const NOT_FOUND_MESSAGE = 'Username or password is incorrect. If you are new here, create a student account below.'; // same text for unknown username and wrong password
const LOCKED_MESSAGE = 'Too many failed sign-in attempts on this account, so it is paused for a short time (about 15 minutes). Wait and try again, or use "Forgot password" to sign in sooner.';

async function handleLogin(req, res, store) {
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
            return res.redirect(303, reactivated ? '/account/dashboard?welcome=back' : '/account');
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
        const profileResult = validateStudentProfile(req.body, organizationOptions);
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
                requireApproval: settings.mailFallback === true
            });
        } catch (error) {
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
            return renderEmailVerificationPage(res, '', 'A verification link has been sent to your university email address. It expires in 24 hours.');
        }

        if (settings.requireAdminApproval) {
            return renderAuthPage(res, 'login', 'Your account was created and is waiting for approval by an administrator. You can sign in once it is approved.', 'success');
        }
        await startSession(username, req, res, store);
        return res.redirect(303, '/account');
    }
    if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
    return renderAuthPage(res, 'signup');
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
    const categories = typeof store.getResourceCategories === 'function'
        ? await store.getResourceCategories()
        : DEFAULT_RESOURCE_CATEGORIES;
    if (req.method === 'GET') {
        const saved = ['profile', 'password', 'devices'].includes(req.query.saved) ? req.query.saved : '';
        const deviceCount = /^\d+$/.test(String(req.query.count || '')) ? Number(req.query.count) : 0;
        const sessions = typeof store.getStudentSessions === 'function'
            ? await store.getStudentSessions(username, getSessionToken(req))
            : [];
        return renderSettingsPage(res, profile, { saved, deviceCount, sessions, categories });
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

    if (req.body?.section === 'password') {
        const current = req.body?.currentPassword;
        const next = req.body?.password;
        if (typeof current !== 'string' || typeof next !== 'string' || typeof req.body?.passwordConfirm !== 'string') {
            return renderSettingsPage(res.status(400), profile, { passwordError: 'Fill in all three password boxes.', categories });
        }
        if (next.length < 8 || next.length > 128) return renderSettingsPage(res.status(400), profile, { passwordError: 'The new password must be between 8 and 128 characters.', categories });
        if (next !== req.body.passwordConfirm) return renderSettingsPage(res.status(400), profile, { passwordError: 'The new passwords do not match.', categories });
        if (next === current) return renderSettingsPage(res.status(400), profile, { passwordError: 'Choose a password that is different from the current one.', categories });
        const security = req.app.locals.security;
        const user = await store.findUser(username);
        const allowed = await security.rateLimit(req, res, 'password-change', 10, 3600);
        if (!allowed) return;
        if (!user || user.legacy || !await verifyPassword(current, user)) {
            return renderSettingsPage(res.status(400), profile, { passwordError: 'The current password is not correct.', categories });
        }
        const salt = randomBytes(16).toString('hex');
        const hash = (await scrypt(next, salt, 64)).toString('hex');
        await store.changeStudentPassword(username, salt, hash, getSessionToken(req));
        return res.redirect(303, '/account/settings?saved=password');
    }

    // Profile section. Email and terms stay as they are; everything else can be changed.
    const displayName = normalizeDisplayName(req.body?.displayName);
    if (displayName === false) {
        return renderSettingsPage(res.status(400), profile, { error: 'Your name must be 2 to 60 characters and cannot contain < or >.', form: req.body, categories });
    }
    const organizationOptions = await store.getSignupOrganizationOptions();
    const result = validateStudentProfile({ ...req.body, universityEmail: profile.university_email, termsAccepted: 'yes' }, organizationOptions);
    if (result.error) return renderSettingsPage(res.status(400), profile, { error: result.error, form: req.body, categories });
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
function formatDashboardDate(value, withTime = false) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleString('en-GB', {
        timeZone: 'Asia/Colombo', day: 'numeric', month: 'short', year: 'numeric',
        ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {})
    });
}

function computeDashboardStats(profile, activity, database, categories) {
    const semester = String(profile.current_semester || 1);
    const safeCategories = Array.isArray(categories) ? categories : [];
    const countLinks = subjects => (Array.isArray(subjects) ? subjects : [])
        .reduce((total, subject) => total + (Array.isArray(subject?.links) ? subject.links.length : 0), 0);
    const categoryStats = safeCategories.map(category => {
        const subjects = database?.[category.slug]?.[semester] || [];
        return {
            id: category.slug,
            label: category.label,
            icon: category.icon,
            subjects: Array.isArray(subjects) ? subjects.length : 0,
            links: countLinks(subjects)
        };
    });
    const bySemester = Array.from({ length: 8 }, (_, index) => {
        const key = String(index + 1);
        const subjects = safeCategories.reduce((total, category) => {
            const rows = database?.[category.slug]?.[key];
            return total + (Array.isArray(rows) ? rows.length : 0);
        }, 0);
        return { semester: index + 1, subjects };
    });
    const profileFields = [profile.display_name, profile.telephone, profile.date_of_birth, profile.gender,
        profile.university_index_no, profile.current_semester, profile.department_id];
    const filled = profileFields.filter(value => value !== null && value !== undefined && String(value).trim() !== '').length;
    const created = activity?.created_at ? new Date(activity.created_at) : null;
    return {
        semester,
        categories: categoryStats,
        bySemester,
        totalThisSemester: categoryStats.reduce((total, item) => total + item.subjects, 0),
        linksThisSemester: categoryStats.reduce((total, item) => total + item.links, 0),
        profilePercent: Math.round((filled / profileFields.length) * 100),
        memberDays: created ? Math.max(0, Math.floor((Date.now() - created.getTime()) / 86400000)) : 0,
        memberSince: formatDashboardDate(activity?.created_at),
        lastLogin: formatDashboardDate(activity?.previous_login_at, true),
        loginCount: Number(activity?.login_count || 0)
    };
}

async function handleDashboard(req, res, store) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
    const username = await getSessionUsername(req, store);
    if (!username) return res.redirect(302, '/account/login');
    const profile = await store.getStudentProfile(username);
    if (!isStudentProfileComplete(profile)) return res.redirect(302, '/account/complete-profile');
    const [activity, database, categories, pins, announcements] = await Promise.all([
        store.getStudentActivity(username),
        content.getDatabase(store, profile.department_id),
    typeof store.getResourceCategories === 'function'
        ? store.getResourceCategories()
        : Promise.resolve([
            ...DEFAULT_RESOURCE_CATEGORIES
        ]),
        typeof store.getStudentPins === 'function'
            ? store.getStudentPins(username, profile.department_id)
            : Promise.resolve([]),
        typeof store.getStudentAnnouncements === 'function'
            ? store.getStudentAnnouncements(username)
            : Promise.resolve([])
    ]);
    const stats = computeDashboardStats(profile, activity, database, categories);
    const maxSubjects = Math.max(1, ...stats.bySemester.map(item => item.subjects));
    const name = escapeHtml(profile.display_name || username);
    const welcomeBack = req.query.welcome === 'back'
        ? '<p class="auth-success" role="status">Welcome back! Your account has been reactivated.</p>' : '';
    const statCard = (label, value, hint = '') => {
        const displayValue = typeof value === 'number'
            ? (Number.isFinite(value) ? String(value) : '0')
            : String(value ?? '');
        return `<div class="dash-stat"><span class="dash-stat-label">${escapeHtml(label)}</span><strong class="dash-stat-value">${escapeHtml(displayValue)}</strong>${hint ? `<small>${escapeHtml(hint)}</small>` : ''}</div>`;
    };
    const categoryCards = stats.categories.map(item => `
        <a class="dash-category" href="/account/learn?class=${item.id}&amp;semNumber=${stats.semester}">
            <span class="dash-category-icon" aria-hidden="true">${item.icon}</span>
            <span class="dash-category-text"><strong>${escapeHtml(item.label)}</strong>
            <small>${item.subjects} subject${item.subjects === 1 ? '' : 's'} · ${item.links} link${item.links === 1 ? '' : 's'}</small></span>
        </a>`).join('');
    const semesterBars = stats.bySemester.map(item => `
        <li${String(item.semester) === stats.semester ? ' class="is-current"' : ''}>
            <span class="dash-bar-label">Sem ${item.semester}</span>
            <span class="dash-bar-track"><span class="dash-bar-fill" style="width:${Math.round((item.subjects / maxSubjects) * 100)}%"></span></span>
            <span class="dash-bar-value">${item.subjects}</span>
        </li>`).join('');
    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex">
    <title>My dashboard - UoVT Student Learning Space Handle</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <div class="main-layout">
        ${renderStudentSidebar({ active: 'overview', semester: stats.semester, categories, pins })}
        <main class="content portal-content">
            <section class="account-hero">
                <p class="account-eyebrow">MY DASHBOARD</p>
                <h1>Hi, ${name}!</h1>
                <p>Semester ${stats.semester} · ${escapeHtml(profile.department || '')}${profile.university ? ' · ' + escapeHtml(profile.university) : ''}</p>
            </section>
            ${welcomeBack}
            ${renderAnnouncementBanner(announcements)}
            <section class="dash-overview-grid">
                <article class="dash-profile-card">
                    <div class="dash-profile-avatar">${escapeHtml((profile.display_name || username).slice(0, 1).toUpperCase())}</div>
                    <div><p class="dash-profile-label">Your profile</p><h2>${name}</h2>
                    <p>${escapeHtml(profile.university || 'University not selected')}</p>
                    <p>${escapeHtml(profile.faculty || '')}${profile.faculty && profile.department ? ' · ' : ''}${escapeHtml(profile.department || '')}</p>
                    <a href="/account/settings">Manage profile and security →</a></div>
                </article>
                <div class="dash-grid" aria-label="Account statistics">
                    ${statCard('Member for', `${stats.memberDays} day${stats.memberDays === 1 ? '' : 's'}`, stats.memberSince ? `Since ${stats.memberSince}` : '')}
                    ${statCard('Total sign-ins', stats.loginCount, stats.lastLogin ? `Last time: ${stats.lastLogin}` : 'This is your first visit')}
                    ${statCard(`Semester ${stats.semester} subjects`, stats.totalThisSemester, `${stats.linksThisSemester} study links for you`)}
                    ${statCard('Profile complete', `${stats.profilePercent}%`, stats.profilePercent < 100 ? 'Add the missing details in settings' : 'All details filled in')}
                </div>
            </section>
            <section class="dash-panel">
                <h2>Your semester ${stats.semester} library</h2>
                <div class="dash-categories">${categoryCards}</div>
            </section>
            <section class="dash-panel">
                ${renderPinBoard(pins, stats.semester)}
            </section>
            <section class="dash-panel">
                <h2>Subjects available per semester</h2>
                <ul class="dash-bars" aria-label="Subjects per semester">${semesterBars}</ul>
            </section>
        </main>
    </div>
    <footer.comp></footer.comp>
</body>
</html>`);
}

function renderAnnouncementBanner(announcements = []) {
    const items = Array.isArray(announcements) ? announcements.slice(0, 10) : [];
    if (!items.length) return '';
    return `<section class="student-announcements" aria-label="Announcements">
        ${items.map(item => `<article class="student-announcement is-${escapeHtml(item.severity)}" data-announcement-id="${item.id}">
            <div><p class="account-eyebrow">NOTICE</p><h2>${escapeHtml(item.title)}</h2><p>${escapeHtml(item.message)}</p></div>
            <button type="button" class="announcement-dismiss" aria-label="Dismiss ${escapeHtml(item.title)}">Dismiss</button>
        </article>`).join('')}
        <script>
            document.currentScript.previousElementSibling.querySelectorAll('.announcement-dismiss').forEach(button => button.addEventListener('click', async () => {
                const card = button.closest('[data-announcement-id]');
                button.disabled = true;
                try {
                    const response = await fetch('/api/announcements/' + encodeURIComponent(card.dataset.announcementId) + '/dismiss', { method: 'POST', credentials: 'same-origin' });
                    if (!response.ok) throw new Error('Announcement could not be dismissed.');
                    card.remove();
                } catch (error) {
                    button.disabled = false;
                    button.textContent = error.message;
                }
            }));
        </script>
    </section>`;
}

function renderStudentSidebar({ active = 'overview', semester = '1', categories = DEFAULT_RESOURCE_CATEGORIES, pins = [] } = {}) {
    const safeCategories = Array.isArray(categories) && categories.length ? categories : DEFAULT_RESOURCE_CATEGORIES;
    const safeSemester = /^[1-8]$/.test(String(semester)) ? String(semester) : '1';
    const linkClass = value => active === value ? ' class="active" aria-current="page"' : '';
    const libraryLinks = safeCategories.map(category => {
        const slug = String(category.slug || '');
        const label = escapeHtml(String(category.label || slug));
        const icon = escapeHtml(String(category.icon || '•'));
        const href = `/account/learn?class=${encodeURIComponent(slug)}&amp;semNumber=${safeSemester}`;
        return `<li><a href="${href}" data-category="${escapeHtml(slug)}"${linkClass(slug)}><span aria-hidden="true">${icon}</span> ${label}</a></li>`;
    }).join('');
    return `<aside class="portal-sidebar">
        <p class="sidebar-eyebrow">STUDENT PORTAL</p>
        <h2 class="sidebar-title">My dashboard</h2>
        <ul>
            <li><a href="/account"${linkClass('overview')}><span aria-hidden="true">◈</span> Overview</a></li>
        </ul>
        <details class="sidebar-library" open>
            <summary><span aria-hidden="true">▤</span> Learning library</summary>
            <ul>${libraryLinks}</ul>
        </details>
        ${renderPinBoard(pins, safeSemester, true)}
        <p class="sidebar-eyebrow sidebar-eyebrow-spaced">MY ACCOUNT</p>
        <ul>
            <li><a href="/account/settings"${linkClass('settings')}><span aria-hidden="true">⚙</span> Profile &amp; settings</a></li>
        </ul>
        <form class="account-logout" action="/account/logout" method="POST">
            <button type="submit">Log out</button>
        </form>
    </aside>`;
}

function renderPinBoard(pins = [], semester = '1', compact = false) {
    const safePins = Array.isArray(pins) ? pins.slice(0, 5) : [];
    const categories = [...new Set(safePins.map(pin => String(pin.category_label || pin.category || 'Other')))];
    const items = safePins.map(pin => {
        const label = escapeHtml(String(pin.link_label || pin.subject_title || 'Pinned resource'));
        const subject = escapeHtml(String(pin.subject_title || ''));
        const href = escapeHtml(String(pin.link_url || '#'));
        const category = escapeHtml(String(pin.category_label || pin.category || 'Other'));
        return `<li data-pin-category="${category}"><a href="${href}" target="_blank" rel="noopener noreferrer"><span aria-hidden="true">${escapeHtml(String(pin.category_icon || '★'))}</span><span><strong>${label}</strong><small>${subject} · ${category}</small></span></a></li>`;
    }).join('');
    const filters = categories.length > 1
        ? `<div class="pin-filters" role="group" aria-label="Filter pinned links"><button type="button" class="is-active" data-pin-filter="all">All</button>${categories.map(category => `<button type="button" data-pin-filter="${escapeHtml(category)}">${escapeHtml(category)}</button>`).join('')}</div>`
        : '';
    return `<section class="pin-board${compact ? ' pin-board-compact' : ''}" data-pin-board>
        <div class="pin-board-heading"><div><p class="sidebar-eyebrow">QUICK ACCESS</p><h2>Pin Board</h2></div><span>${safePins.length}/5</span></div>
        ${filters}
        ${safePins.length ? `<ul>${items}</ul>` : '<p class="pin-board-empty">Pin up to five resources from the learning library for instant access.</p>'}
    </section>
    <script>
        (() => {
            const board = document.currentScript.previousElementSibling;
            if (!board) return;
            board.querySelectorAll('[data-pin-filter]').forEach(button => button.addEventListener('click', () => {
                const filter = button.dataset.pinFilter;
                board.querySelectorAll('[data-pin-filter]').forEach(item => item.classList.toggle('is-active', item === button));
                board.querySelectorAll('[data-pin-category]').forEach(item => {
                    item.hidden = filter !== 'all' && item.dataset.pinCategory !== filter;
                });
            }));
        })();
    </script>`;
}

// '' = no name; false = invalid; otherwise the cleaned name.
function normalizeDisplayName(value) {
    if (typeof value !== 'string') return '';
    const name = value.trim().replace(/\s+/g, ' ');
    if (!name) return '';
    return name.length >= 2 && name.length <= 60 && !/[<>\u0000-\u001F]/.test(name) ? name : false;
}

function renderSettingsPage(res, profile, { saved = '', deviceCount = 0, sessions = [], error = '', passwordError = '', dangerError = '', dangerKind = '', form = null, categories = DEFAULT_RESOURCE_CATEGORIES } = {}) {
    const value = (field, fallback) => escapeHtml(String(form?.[field] ?? fallback ?? ''));
    const dob = profile.date_of_birth instanceof Date ? profile.date_of_birth.toISOString().slice(0, 10) : String(profile.date_of_birth || '').slice(0, 10);
    const semester = Number(form?.currentSemester ?? profile.current_semester);
    const gender = form?.gender ?? profile.gender;
    const semesterOptions = Array.from({ length: 8 }, (_, index) =>
        `<option value="${index + 1}"${semester === index + 1 ? ' selected' : ''}>Semester ${index + 1}</option>`).join('');
    const genderOptions = [['female', 'Female'], ['male', 'Male'], ['other', 'Other'], ['prefer_not_to_say', 'Prefer not to say']]
        .map(([id, label]) => `<option value="${id}"${gender === id ? ' selected' : ''}>${label}</option>`).join('');
    const notice = (text, kind) => text ? `<p class="${kind === 'ok' ? 'auth-success' : 'auth-message'}" role="${kind === 'ok' ? 'status' : 'alert'}">${escapeHtml(text)}</p>` : '';
    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex">
    <title>Profile &amp; settings - UoVT Student Learning Space Handle</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <div class="main-layout settings-layout">
        ${renderStudentSidebar({ active: 'settings', semester: profile.current_semester || 1, categories })}
        <main class="content portal-content settings-content"><section class="auth-card signup-card completion-card">
        <p class="account-eyebrow">MY ACCOUNT</p>
        <h2>Profile &amp; settings</h2>
        <p class="auth-intro"><a href="/account/learn">← Learning library</a> · <a href="/account">My dashboard</a></p>
        <nav class="settings-tabs" role="tablist" aria-label="Settings sections">
            <button type="button" class="settings-tab is-active" role="tab" id="settings-tab-profile" data-settings-tab="profile" aria-controls="settings-panel-profile" aria-selected="true" tabindex="0">Profile details</button>
            <button type="button" class="settings-tab" role="tab" id="settings-tab-security" data-settings-tab="security" aria-controls="settings-panel-security" aria-selected="false" tabindex="-1">Password &amp; security</button>
            <button type="button" class="settings-tab" role="tab" id="settings-tab-danger" data-settings-tab="danger" aria-controls="settings-panel-danger" aria-selected="false" tabindex="-1">Account controls</button>
        </nav>
        ${saved === 'profile' ? notice('Your details were saved.', 'ok') : ''}
        ${notice(error, 'error')}
        <section class="settings-tab-panel is-active" id="settings-panel-profile" role="tabpanel" aria-labelledby="settings-tab-profile" data-settings-panel="profile">
        <form action="/account/settings" method="POST">
            <input type="hidden" name="section" value="profile">
            <fieldset class="settings-fieldset">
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
            <fieldset class="settings-fieldset">
                <legend>University details</legend>
                <p class="settings-section-help">These details control which learning resources appear in your library.</p>
            <div class="signup-grid settings-form-grid">
                <fieldset class="organization-selectors" data-organization-form data-university="${escapeHtml(String(form?.universityId ?? profile.university_id ?? ''))}" data-department="${escapeHtml(String(form?.departmentId ?? profile.department_id ?? ''))}">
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
                    <small data-organization-status aria-live="polite" hidden></small>
                </fieldset>
                <div class="form-group"><label for="currentSemester">Current semester</label>
                    <select id="currentSemester" name="currentSemester" required aria-describedby="semester-help">${semesterOptions}</select>
                    <small id="semester-help" class="field-help">Choose the semester you are currently studying.</small></div>
                <div class="form-group"><label for="gender">Gender</label>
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
            <button type="submit">Save details</button>
        </form>
        </section>
        <hr>
        <section class="settings-tab-panel" id="settings-panel-security" role="tabpanel" aria-labelledby="settings-tab-security" data-settings-panel="security" hidden>
        <div class="settings-panel-heading"><div><p class="settings-kicker">PROTECT YOUR ACCOUNT</p><h3>Password &amp; security</h3></div><span class="settings-status-badge">Secure access</span></div>
        <p class="settings-section-help">Update your password regularly and review signed-in devices. Changing your password signs out every other device.</p>
        ${saved === 'password' ? notice('Password changed. Other devices were signed out.', 'ok') : ''}
        ${saved === 'devices' ? notice(`${deviceCount} other device session(s) signed out.`, 'ok') : ''}
        ${notice(passwordError, 'error')}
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
            </fieldset>
            <button type="submit">Change password</button>
        </form>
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
        <div class="settings-panel-heading"><div><p class="settings-kicker">ACCOUNT LIFECYCLE</p><h3>Account controls</h3></div></div>
        <p class="settings-section-help">These actions affect access to your account. Review the details carefully before continuing.</p>
        ${notice(dangerError, 'error')}
        <fieldset class="settings-fieldset danger-fieldset">
        <legend>Deactivate or delete my account</legend>
        <details class="danger-zone"${dangerKind === 'deactivate' ? ' open' : ''}>
            <summary>Take a break: deactivate my account</summary>
            <p>You will be signed out on all devices and cannot use the library while the account is deactivated. Nothing is deleted: sign in again with your password any time and it is reactivated.</p>
            <form action="/account/settings" method="POST" onsubmit="return confirm('Deactivate your account and sign out?');">
                <input type="hidden" name="section" value="deactivate">
                <div class="form-group"><label for="deactivatePassword">Current password</label>
                    <input type="password" id="deactivatePassword" name="confirmPassword" autocomplete="current-password" maxlength="128" required></div>
                <button type="submit" class="danger-soft">Deactivate my account</button>
            </form>
        </details>
        <details class="danger-zone danger-zone-delete"${dangerKind === 'delete' ? ' open' : ''}>
            <summary>Delete my account permanently</summary>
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
                    fields.find(field => !field.checkValidity())?.focus();
                }
            });
        });
    </script>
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
                    await req.app.locals.mailService.sendPasswordReset(universityEmail, token);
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

async function handleLogout(req, res, store) {
    if (req.method === 'GET') {
        if (!await getSessionUsername(req, store)) return res.redirect(302, '/account/login');
        return res.send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Logout</title></head>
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
    const loginScript = componentName === 'login'
        ? `<script>${options.loggedOut ? `try { Object.keys(sessionStorage).filter(key => key.startsWith('uovt-')).forEach(key => sessionStorage.removeItem(key)); localStorage.setItem('uovt-logout', String(Date.now())); } catch (error) { console.error('Session cache cleanup failed:', error); }` : ''}
        document.addEventListener('submit', async event => {
            const form = event.target.closest('.auth-card form[action="/account/login"], .auth-card form[action="/account/resend-verification"]');
            if (!form) return;
            event.preventDefault();
            const button = form.querySelector('button[type="submit"], button:not([type])');
            const originalLabel = button?.textContent || '';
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

                const resendResult = resultPage.querySelector('form[action="/account/resend-verification"]');
                if (resendResult && !document.querySelector('.verification-resend')) {
                    const resendForm = document.createElement('form');
                    resendForm.className = 'verification-resend';
                    resendForm.action = '/account/resend-verification';
                    resendForm.method = 'POST';
                    const username = document.createElement('input');
                    username.type = 'hidden';
                    username.name = 'username';
                    username.value = resendResult.querySelector('[name="username"]')?.value || '';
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
                if (button?.isConnected) {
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
            ? `<signup.comp></signup.comp>`
            : `<forgot.comp></forgot.comp>`;
    const title = componentName === 'login'
        ? 'Log in'
        : componentName === 'signup'
            ? 'Sign up'
            : 'Password recovery';

    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title} - UoVT Student Learning Space Handle</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet">
</head>
<body>
    <nav.comp></nav.comp>
    <main class="auth-container"><section class="auth-card${componentName === 'signup' ? ' signup-card' : ''}">
        ${errorMarkup}
        ${formMarkup}
        ${resendMarkup}
    </section></main>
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
    <title>Email verification - UoVT Student Learning Space Handle</title>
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
    <title>Reset password - UoVT Student Learning Space Handle</title>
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
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Organization verification pending - UoVT Student Learning Space Handle</title><link href="/css/global.css" rel="stylesheet"><link href="/css/account.css" rel="stylesheet"></head>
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
    const semesterOptions = Array.from({ length: 8 }, (_, index) =>
        `<option value="${index + 1}">Semester ${index + 1}</option>`
    ).join('');

    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Complete student profile - UoVT Student Learning Space Handle</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet">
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
                    <small data-organization-status aria-live="polite" hidden></small>
                </fieldset>
                <div class="form-group">
                    <label for="currentSemester">Current semester</label>
                    <select id="currentSemester" name="currentSemester" required>
                        <option value="" selected disabled>Choose your semester</option>
                        ${semesterOptions}
                    </select>
                </div>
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

async function startSession(username, req, res, store, trusted = false) {
    const token = randomBytes(32).toString('base64url');
    const ttl = trusted ? 30 * 86400 : SESSION_TTL_SECONDS;
    await store.createSession(token, username, 'student', ttl, {
        userAgent: req.headers['user-agent'],
        ipHash: req.app.locals.security.identify(req).ipHash
    });
    res.setHeader('Set-Cookie', makeSessionCookie(token, req, false, ttl));
}

function makeSessionCookie(token, req, clear = false, maxAge = SESSION_TTL_SECONDS) {
    const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
    return `sessionToken=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${clear ? 0 : maxAge}${secure ? '; Secure' : ''}`;
}

function getSessionToken(req) {
    const cookieHeader = req.headers?.cookie || '';
    const sessionCookie = cookieHeader.split(';').map(cookie => cookie.trim()).find(cookie => cookie.startsWith('sessionToken='));
    return sessionCookie ? sessionCookie.slice('sessionToken='.length) : '';
}

async function getSessionUsername(req, store) {
    const token = getSessionToken(req);
    if (!token) return null;
    const username = await store.getSession(token, 'student');
    if (!username) return null;
    const settings = await effectiveSettings(req, store);
    if (!settings.emailVerificationRequired) return username;
    const user = await store.findUser(username);
    return user && (user.legacy || user.emailVerified === true) ? username : null;
}

// Mail is OPTIONAL. If an administrator asked for e-mail verification but no SMTP keys are configured
// (or sending is down), we do not block sign-up: verification is switched off for that request and the
// account waits for administrator approval instead.
async function effectiveSettings(req, store) {
    const settings = await store.getSystemSettings();
    const mail = req?.app?.locals?.mailService;
    const mailReady = Boolean(mail && typeof mail.isConfigured === 'function' && mail.isConfigured());
    if (settings.emailVerificationRequired && !mailReady) {
        return { ...settings, emailVerificationRequired: false, requireAdminApproval: true, mailFallback: true };
    }
    return settings;
}

function normalizeUsername(value) {
    if (typeof value !== 'string') return null;
    const username = value.trim().toLowerCase();
    return /^[a-z0-9._-]{3,32}$/.test(username) ? username : null;
}

function validateStudentProfile(body, organizationOptions) {
    const universityIndexNo = normalizeUniversityIndexNo(body?.universityIndexNo);
    const universitySelection = typeof body?.universityId === 'string' ? body.universityId : '';
    const facultySelection = typeof body?.facultyId === 'string' ? body.facultyId : '';
    const departmentSelection = typeof body?.departmentId === 'string' ? body.departmentId : '';
    const currentSemester = Number(body?.currentSemester);
    const gender = body?.gender;
    const dateOfBirth = body?.dateOfBirth;
    const telephone = normalizeTelephone(body?.telephone);
    const universityEmail = normalizeUniversityEmail(body?.universityEmail);

    if (!universityIndexNo) {
        return { error: 'Enter a valid university index number (letters, numbers, slash, or hyphen).' };
    }
    const university = organizationOptions.universities.find(item => String(item.id) === universitySelection);
    const faculty = organizationOptions.faculties.find(item =>
        String(item.id) === facultySelection && String(item.university_id) === universitySelection
    );
    const department = organizationOptions.departments.find(item =>
        String(item.id) === departmentSelection && faculty && String(item.faculty_id) === String(faculty.id)
    );
    const newUniversity = universitySelection === '__new__';
    const newFaculty = facultySelection === '__new__';
    const newDepartment = departmentSelection === '__new__';

    if ((!newUniversity && !university)
        || (!newFaculty && !faculty)
        || (!newDepartment && !department)
        || (newUniversity && (!newFaculty || !newDepartment))
        || (newFaculty && !newDepartment)) {
        return { error: 'Choose a campus, faculty, and department from the lists, or choose “Not listed” to request a new option.' };
    }
    const universityName = newUniversity
        ? normalizeOrganizationRequestName(body?.universityName)
        : university.name;
    const facultyName = newFaculty
        ? normalizeOrganizationRequestName(body?.facultyName)
        : faculty.name;
    const departmentName = newDepartment
        ? normalizeOrganizationRequestName(body?.departmentName)
        : department.name;
    if (!universityName || !facultyName || !departmentName) {
        return { error: 'Enter valid campus, faculty, and department names for the new option.' };
    }
    if (!Number.isInteger(currentSemester) || currentSemester < 1 || currentSemester > 8) {
        return { error: 'Choose your current semester.' };
    }
    if (!GENDER_OPTIONS.includes(gender)) {
        return { error: 'Choose a gender option or select “Prefer not to say”.' };
    }
    if (!isValidBirthDate(dateOfBirth)) {
        return { error: 'Enter a valid birthday that is not in the future.' };
    }
    if (body?.telephone && !telephone) {
        return { error: 'Enter a valid telephone number, or leave that optional field blank.' };
    }
    if (!universityEmail) {
        return { error: 'Enter a valid email address. It is required and is used for verification and password recovery.' };
    }
    if (body?.termsAccepted !== 'yes') {
        return { error: 'Please agree to the Terms and Conditions and confirm that you have read the Privacy Notice.' };
    }

    return {
        profile: {
            universityIndexNo,
            universityId: newUniversity ? null : university.id,
            universityName,
            facultyName,
            departmentName,
            department: departmentName,
            faculty: facultyName,
            departmentId: newDepartment ? null : department.id,
            currentSemester,
            gender,
            dateOfBirth,
            telephone,
            universityEmail
        }
    };
}

function normalizeOrganizationRequestName(value) {
    if (typeof value !== 'string') return null;
    const name = value.trim().replace(/\s+/g, ' ');
    return name.length >= 2 && name.length <= 100 && !/[\r\n<>]/.test(name) ? name : null;
}

function isStudentProfileComplete(profile) {
    return Boolean(
        profile?.university_index_no
        && profile.department
        && profile.university_id
        && profile.faculty
        && profile.department_id
        && profile.current_semester
        && profile.gender
        && profile.date_of_birth
        && profile.university_email
        && profile.terms_accepted_at
    );
}

function normalizeUniversityIndexNo(value) {
    if (typeof value !== 'string') return null;
    const indexNo = value.trim().toUpperCase();
    return /^[A-Z0-9][A-Z0-9/-]{2,31}$/.test(indexNo) ? indexNo : null;
}

function normalizeUniversityEmail(value) {
    if (typeof value !== 'string') return null;
    const email = value.trim().toLowerCase();
    return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function normalizeTelephone(value) {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string') return null;
    const telephone = value.trim();
    if (!telephone) return '';
    return /^[+0-9() .-]{7,24}$/.test(telephone)
        && (telephone.match(/[0-9]/g) || []).length >= 7
        ? telephone
        : null;
}

function isValidBirthDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime())
        && date.toISOString().slice(0, 10) === value
        && value <= new Date().toISOString().slice(0, 10);
}

async function verifyPassword(password, user) {
    const expectedHash = Buffer.from(user.passwordHash, 'hex');
    if (expectedHash.length !== 64) return false;
    const actualHash = await scrypt(password, user.salt, 64);
    return timingSafeEqual(actualHash, expectedHash);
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

const DATABASE_CACHE = new Map();

class content {
    static getPageHeader(pageClass) {
        const headers = {
            lectureVideo: '<h2>Lecture videos</h2><p>Watch lectures and playlists for your programme here.</p>',
            pastPaper: '<h2>Past papers</h2><p>Browse past examination papers and answers here.</p>',
            lecturePresenNote: '<h2>Presentations and notes</h2><p>Find lecture notes and presentation slides here.</p>',
            shortNote: '<h2>Short notes</h2><p>Review concise notes to support your exam preparation.</p>',
            studentHandbook: '<h2>Student handbook</h2><p>Find the student handbook and academic guidance documents here.</p>',
            otherDocuments: '<h2>Other documents</h2><p>Browse other documents related to your studies here.</p>'
        };
        return headers[pageClass] || '<h2>Welcome!</h2><p>Choose a collection from the menu.</p>';
    }

    static renderSemesterTabs(semNumber, pageClass) {
        let html = '<section class="semester-tabs">';
        html += '<div class="semester-tabs-heading"><div><p class="control-eyebrow">YOUR STUDY PLAN</p><h3>Choose a semester:</h3></div><p>Switch instantly without reloading the library.</p></div>';
        html += '<div class="semester-tabs-list">';
        
        for (let i = 1; i <= 8; i++) {
            const isActive = String(semNumber) === String(i);
            html += `<a href="/account/learn?class=${encodeURIComponent(pageClass)}&amp;semNumber=${i}" data-semester="${i}" class="semester-tab${isActive ? ' active' : ''}"${isActive ? ' aria-current="page"' : ''}>Sem ${i}</a>`;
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

    static async getDatabase(store, departmentId) {
        const key = String(departmentId || 'all');
        const cached = DATABASE_CACHE.get(key);
        if (cached && cached.expiresAt > Date.now()) return cached.value;
        const value = await store.getPortalDatabase(departmentId);
        DATABASE_CACHE.set(key, { value, expiresAt: Date.now() + 30_000 });
        return value;
    }

    static renderSubjectsContent(db, pageClass, semNumber) {
        const subjects = db[pageClass]?.[semNumber] || [];

        if (subjects.length === 0) {
            return `<div class="empty-state">
                <p>No resources have been added for this semester yet.</p>
            </div>`;
        }


        let html = `<h2 class="subject-list-title">Semester ${semNumber} subjects</h2><section class="subject-grid" aria-label="Learning resources">`;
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
