import LoginForm from '../../../component/login.comp.jsx';
import SignupForm from '../../../component/signup.comp.jsx';
import { escapeHtml } from '../../../lib/html.js';
import { pageTitle } from '../../../lib/ui-config.js';

export default async function representativeLoginPage(req, res) {
    try {
        const store = req.app.locals.portalStore;
        const token = req.app.locals.security.parseCookies(req).sessionToken;
        const username = token ? await store.getSession(token, 'student') : null;
        if (username) {
            const profile = await store.getStudentProfile(username);
            return res.redirect(302, profile?.department_id ? '/team/representative' : '/account/complete-profile');
        }

        const signup = req.query?.mode === 'signup';
        // The student form's submit button takes the workspace's button look (the form itself is the shared student component).
        const workspaceButton = markup => markup.replace('<button type="submit">', '<button type="submit" class="rep-button primary">');
        const loginMarkup = workspaceButton(LoginForm())
            .replace('action="/account/login"', 'action="/account/login?next=%2Fteam%2Frepresentative"')
            .replace('href="/account/signup"', 'href="/team/representative/login?mode=signup"');
        const signupMarkup = workspaceButton(SignupForm()).replace('href="/account/login"', 'href="/team/representative/login"');
        const title = signup ? 'Create your student account' : 'Welcome back';
        const intro = signup
            ? 'Create your student account first. Once you are signed in, you can request representative access for your department.'
            : 'Sign in with your student account to continue to your representative workspace.';
        const formMarkup = signup ? signupMarkup : loginMarkup;

        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex, nofollow">
    <title>${escapeHtml(pageTitle(title, { space: 'representative' }))}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=Nunito:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/account.css" rel="stylesheet">
    <link href="/css/representative.css" rel="stylesheet">
    <link href="/css/representative-auth.css" rel="stylesheet">
</head>
<body class="rep-body rep-auth-page">
    <a class="rep-skip" href="#auth-main">Skip to sign in</a>
    <main class="rep-auth-shell" id="auth-main" tabindex="-1">
        <aside class="rep-auth-story">
            <a class="rep-auth-logo" href="/team"><span class="rep-brand-mark">U</span><span>ULLMS <small>Learning Links</small></span></a>
            <div class="rep-auth-story-copy">
                <span class="rep-auth-story-kicker">YOUR DEPARTMENT. YOUR COMMUNITY.</span>
                <h1>Make learning feel a little more connected.</h1>
                <p>Share trusted lecture videos with your classmates and keep in touch with the admin team, all in one welcoming space.</p>
                <div class="rep-auth-story-note"><span aria-hidden="true">✦</span><span><strong>Every helpful link makes a difference.</strong><small>Representative access is reviewed by an admin after you sign in.</small></span></div>
            </div>
            <svg class="rep-auth-illustration" aria-hidden="true" viewBox="0 0 360 260"><path class="rep-auth-blob" d="M37 154C20 93 71 33 137 30c57-3 72 26 116 32 69 10 101 66 64 122-37 55-111 58-173 47-49-9-91-30-107-77Z"/><path d="M115 183c9-60 43-97 100-110m-79 93c-12-19-24-26-41-27m65 5c8-19 21-28 43-31m-30 47c15-7 32-6 49 1" /><circle cx="266" cy="68" r="15"/><path d="M266 58v20m-10-10h20M82 92v18m-9-9h18M282 161v13m-7-6h14" /><path d="M167 118c-18-22-48-2-29 21l31 31 33-34c17-21-9-41-27-20l-4 5Z" class="rep-auth-heart"/></svg>
            <p class="rep-auth-story-footer">A brighter way to share what you know.</p>
        </aside>
        <section class="rep-auth-card" aria-labelledby="rep-auth-heading">
            <div class="rep-auth-mobile-mark"><span class="rep-brand-mark">U</span><span>ULLMS <small>Learning Links</small></span></div>
            <p class="rep-auth-eyebrow">${signup ? 'LET’S GET YOU STARTED' : 'DEPARTMENT REPRESENTATIVE'}</p>
            <h2 id="rep-auth-heading">${escapeHtml(title)}</h2>
            <p class="rep-auth-intro">${escapeHtml(intro)}</p>
            <div class="rep-auth-feedback" data-auth-feedback role="status" aria-live="polite" hidden></div>
            <div class="rep-auth-component">${formMarkup}</div>
            <div class="rep-auth-footnote"><span aria-hidden="true">♡</span><span>Already a representative? Sign in with the student account linked to your department.</span></div>
            <a class="rep-auth-home" href="/team/representative">Back to representative workspace</a>
        </section>
    </main>
    <script>
        (() => {
            const feedback = document.querySelector('[data-auth-feedback]');
            function showFeedback(message, success) {
                feedback.hidden = false;
                feedback.textContent = message;
                feedback.classList.toggle('is-success', success);
                feedback.setAttribute('role', success ? 'status' : 'alert');
            }
            document.addEventListener('submit', async event => {
                const form = event.target.closest('.rep-auth-component form[action^="/account/"]');
                if (!form) return;
                event.preventDefault();
                const button = form.querySelector('button[type="submit"], button:not([type])');
                const originalLabel = button?.textContent || '';
                const endpoint = new URL(form.action, window.location.href);
                if (endpoint.pathname === '/account/login') endpoint.searchParams.set('next', '/team/representative');
                const values = new URLSearchParams(new FormData(form));
                if (button) { button.disabled = true; button.textContent = 'Please wait…'; }
                feedback.hidden = true;
                try {
                    const response = await fetch(endpoint.href, {
                        method: 'POST',
                        credentials: 'same-origin',
                        cache: 'no-store',
                        headers: { Accept: 'text/html', 'Content-Type': 'application/x-www-form-urlencoded' },
                        body: values
                    });
                    const html = await response.text();
                    const result = new DOMParser().parseFromString(html, 'text/html');
                    const message = result.querySelector('.auth-message');
                    const finalPath = new URL(response.url, window.location.href).pathname;
                    if (response.redirected && (finalPath === '/team/representative' || finalPath === '/account')) {
                        window.location.assign('/team/representative');
                        return;
                    }
                    if (message) {
                        const success = message.classList.contains('success');
                        showFeedback(message.textContent.trim(), success);
                        if (success && endpoint.pathname === '/account/signup') {
                            const loginLink = document.createElement('a');
                            loginLink.href = '/team/representative/login';
                            loginLink.textContent = 'Go to sign in';
                            loginLink.className = 'rep-auth-feedback-link';
                            feedback.append(document.createElement('br'), loginLink);
                        }
                    } else {
                        showFeedback(response.ok ? 'We could not complete that request. Please check your details and try again.' : 'The student account service is temporarily unavailable. Please try again.', false);
                    }
                } catch (error) {
                    console.error('Representative sign-in request failed:', error);
                    showFeedback('We could not reach the student account service. Check your connection and try again.', false);
                } finally {
                    if (button?.isConnected) { button.disabled = false; button.textContent = originalLabel; }
                }
            });
        })();
    </script>
</body>
</html>`);
    } catch (error) {
        console.error('Representative login page failed:', error);
        if (!res.headersSent) return res.status(503).send('Representative sign-in is temporarily unavailable. Please try again later.');
    }
}
