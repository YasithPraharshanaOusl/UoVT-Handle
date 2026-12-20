import { escapeHtml as e } from '../../../lib/html.js';
import { pageTitle } from '../../../lib/ui-config.js';

const page = (error = '', token = '', username = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${e(pageTitle("Sign in", { space: "management" }))}</title><link href="/css/global.css" rel="stylesheet"><link href="/css/admin.css" rel="stylesheet"><link href="/css/management-workspace.css" rel="stylesheet"></head><body class="mw-auth-body"><a class="mw-auth-home" href="/team">ULLMS <span>TEAM PORTAL</span></a><main class="mw-auth-card"><div class="mw-auth-mark">U</div><p class="mw-auth-eyebrow">MANAGEMENT WORKSPACE</p><h1>Welcome back</h1><p class="mw-auth-copy">Sign in with your System Manager account to continue.</p>${error ? `<p class="mw-auth-error" role="alert">${e(error)}</p>` : ''}<form method="POST" action="/team/management/login" autocomplete="off"><label>Username<input name="username" required maxlength="60" autocomplete="username" value="${e(username)}"></label><label>Password<input name="password" type="password" required maxlength="200" autocomplete="current-password"></label><button type="submit">Sign in to workspace <span>→</span></button></form><p class="mw-auth-foot">Need access? Contact your System Administrator.</p><a class="mw-auth-back" href="/team">← Back to workspaces</a></main></body></html>`;

export default async function (req, res) {
    const { manager, security, csrfToken } = req.management;
    if (req.method === 'GET') return res.send(page(String(req.query.err || '').slice(0, 200), csrfToken));
    if (req.method !== 'POST') return res.status(405).send('Method not allowed.');
    const username = String(req.body?.username || '').trim().slice(0, 60);
    const password = String(req.body?.password || '').slice(0, 200);
    try {
        const throttle = await security.checkThrottle(req, 'manager');
        if (throttle.blocked) {
            res.setHeader('Retry-After', String(throttle.retryAfter));
            return res.status(429).send(page(`Too many failed attempts. Try again in ${security.describeWait(throttle.retryAfter)}.`, csrfToken, username));
        }
        const { row, valid } = await req.management.checkPassword(username, password);
        const blocked = row && (row.approval !== 'approved' || !row.active || row.removed_at || row.blocked_permanent || (row.blocked_until && Date.parse(row.blocked_until) > Date.now()));
        if (row && valid && blocked) {
            return res.status(403).send(page('This manager account is inactive or blocked. Contact the System Administrator.', csrfToken, username));
        }
        if (row && valid) {
            await security.recordSuccess(req, 'manager');
            await req.management.signIn(row);
            return res.redirect(303, row.must_change_password ? '/team/management/password' : '/team/management/dashboard');
        }
        const failure = await security.recordFailure(req, 'manager', { username: username || null, detail: 'Management Workspace sign-in failed.' });
        if (failure.deviceBlocked) return res.status(403).send(page('This device has been blocked after repeated failed attempts.', csrfToken, username));
        return res.status(401).send(page('Username or password is incorrect.', csrfToken, username));
    } catch (error) {
        console.error('Management sign-in failed:', error);
        return res.status(503).send(page('Sign-in is temporarily unavailable. Please try again.', csrfToken, username));
    }
}
