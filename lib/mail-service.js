import nodemailer from 'nodemailer';

export function createMailService() {
    let transporter;

    function getTransporter() {
        if (transporter) return transporter;

        const host = process.env.SMTP_HOST;
        const port = Number(process.env.SMTP_PORT || 587);
        const user = process.env.SMTP_USER;
        const password = process.env.SMTP_PASSWORD || process.env.SMTP_PASS;
        const from = process.env.SMTP_FROM || user;

        if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !user || !password || !from) {
            const error = new Error('Password recovery email is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, and SMTP_FROM.');
            error.code = 'PORTAL_EMAIL_NOT_CONFIGURED';
            throw error;
        }

        transporter = nodemailer.createTransport({
            host,
            port,
            secure: port === 465,
            requireTLS: port !== 465,
            auth: { user, pass: password },
            connectionTimeout: 10000,
            greetingTimeout: 10000,
            socketTimeout: 15000
        });
        return transporter;
    }

    function getBaseUrl() {
        const configuredUrl = process.env.APP_BASE_URL
            || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : `http://localhost:${process.env.PORT || 5000}`);
        const baseUrl = new URL(configuredUrl);
        if (baseUrl.protocol !== 'https:' && baseUrl.hostname !== 'localhost' && baseUrl.hostname !== '127.0.0.1') {
            const error = new Error('APP_BASE_URL must use HTTPS outside local development.');
            error.code = 'PORTAL_EMAIL_NOT_CONFIGURED';
            throw error;
        }
        return baseUrl;
    }

    // Mail is optional. true only when every SMTP key is present and the base URL is usable.
    function isConfigured() {
        try {
            prepare();
            return true;
        } catch {
            return false;
        }
    }

    function prepare() {
        getBaseUrl();
        getTransporter();
        return true;
    }

    async function sendPasswordReset(email, token, { recovery = false } = {}) {
        // A link sent to the recovery address says so, so the reader knows why it did not go to the university e-mail.
        const why = recovery ? ' This link was sent to the recovery e-mail address saved on the account.' : '';
        const baseUrl = getBaseUrl();
        const resetUrl = new URL('/account/reset-password', baseUrl);
        resetUrl.searchParams.set('token', token);
        await getTransporter().sendMail({
            from: process.env.SMTP_FROM || process.env.SMTP_USER,
            to: email,
            subject: 'Reset your ULLMS password',
            text: `We received a request to reset the password for your ULLMS account.\n\nUse this one-time link within 30 minutes:\n${resetUrl.toString()}\n\nIf you did not request this, you can ignore this email.${why}`,
            html: `<p>We received a request to reset the password for your ULLMS account.</p><p><a href="${escapeHtml(resetUrl.toString())}">Reset your password</a></p><p>This one-time link expires in 30 minutes. If you did not request this, you can ignore this email.${escapeHtml(why)}</p>`
        });
    }

    async function sendEmailVerification(email, token) {
        const baseUrl = getBaseUrl();
        const verificationUrl = new URL('/account/verify-email', baseUrl);
        verificationUrl.searchParams.set('token', token);
        await getTransporter().sendMail({
            from: process.env.SMTP_FROM || process.env.SMTP_USER,
            to: email,
            subject: 'Verify your ULLMS email',
            text: `Confirm your email address to activate your ULLMS account:\n${verificationUrl.toString()}\n\nThis one-time link expires in 24 hours. If you did not create an account, you can ignore this email.`,
            html: `<p>Confirm your email address to activate your ULLMS account.</p><p><a href="${escapeHtml(verificationUrl.toString())}">Verify your email address</a></p><p>This one-time link expires in 24 hours. If you did not create an account, you can ignore this email.</p>`
        });
    }

    async function sendDeveloperLoginCode(email, code) {
        await getTransporter().sendMail({
            from: process.env.SMTP_FROM || process.env.SMTP_USER,
            to: email,
            subject: 'Your ULLMS developer sign-in code',
            text: `Your developer sign-in code is ${code}. It expires in 10 minutes. If you did not request this code, secure your developer credentials immediately.`,
            html: `<p>Your developer sign-in code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:8px">${escapeHtml(code)}</p><p>It expires in 10 minutes. If you did not request this code, secure your developer credentials immediately.</p>`
        });
    }

    async function sendSupportReply(email, subject, message) {
        const cleanEmail = String(email || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            const error = new Error('The guest support contact e-mail is invalid.');
            error.code = 'PORTAL_EMAIL_INVALID';
            throw error;
        }
        const cleanSubject = String(subject || 'Your support request').trim().slice(0, 160);
        const cleanMessage = String(message || '').trim().slice(0, 1000);
        if (!cleanMessage) return false;
        const notice = 'This message was sent to the contact e-mail you gave us for your guest support chat. To continue the conversation, reopen the support panel in the same browser where you started the chat. This mailbox is not monitored.';
        await getTransporter().sendMail({
            from: process.env.SMTP_FROM || process.env.SMTP_USER,
            to: cleanEmail,
            subject: ('ULLMS support replied: ' + cleanSubject).slice(0, 200),
            text: 'The ULLMS support team replied to your request: ' + cleanSubject + '\n\n' + cleanMessage + '\n\n' + notice,
            html: '<p>The ULLMS support team replied to your request: <strong>' + escapeHtml(cleanSubject) + '</strong></p><blockquote>' + escapeHtml(cleanMessage).split(String.fromCharCode(10)).join('<br>') + '</blockquote><p>' + escapeHtml(notice) + '</p>'
        });
        return true;
    }
    async function sendSecurityAlert(email, subject, message) {
        await getTransporter().sendMail({
            from: process.env.SMTP_FROM || process.env.SMTP_USER,
            to: email,
            subject: `[ULLMS] ${subject}`.slice(0, 200),
            text: message,
            html: `<p>${escapeHtml(message)}</p>`
        });
    }

    return { isConfigured, prepare, sendPasswordReset, sendEmailVerification, sendDeveloperLoginCode, sendSecurityAlert, sendSupportReply };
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
