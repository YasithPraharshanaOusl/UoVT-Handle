// One place that reads and checks environment variables when the server starts.
// A problem is printed once, clearly, at startup instead of showing up later as a confusing page error.
//
// REQUIRED variables are needed for the site to work. OPTIONAL variables switch a feature on when present;
// when they are missing the feature is simply off and the site keeps working (e.g. no SMTP = no e-mail).

export const APP_NAME = 'University Learning Links Management Space';
export const APP_SHORT_NAME = 'ULLMS';

export const REQUIRED_ENV = [
    ['SUPABASE_DB_CONNECTION_STRING', 'Database connection (use the transaction pooler, port 6543, on Vercel)'],
    ['ADMIN_USERNAME', 'Admin console username'],
    ['ADMIN_PASSWORD', 'Admin console password (12+ characters)']
];

export const OPTIONAL_ENV = [
    ['MONGODB_CONNECTION_STRING', 'MongoDB connection string (mongodb+srv://...). The support chat is stored here.'],
    ['MONGODB_DB_NAME', 'MongoDB database name for the support chat (default ullms_support)'],
    ['UPSTASH_REDIS_REST_URL', 'Shared rate-limit / cache storage (Upstash)'],
    ['UPSTASH_REDIS_REST_TOKEN', 'Token for the Upstash URL'],
    ['DEV_USERNAME', 'Developer console username'],
    ['DEV_PASSWORD', 'Developer console password (12+ characters)'],
    ['DEV_VERIFY_TOKEN', 'Developer private verification token (16+ characters)'],
    ['DEV_EMAIL', 'Developer e-mail for sign-in codes and alerts (needs SMTP)'],
    ['SMTP_HOST', 'E-mail: SMTP server'],
    ['SMTP_PORT', 'E-mail: SMTP port (587 or 465)'],
    ['SMTP_USER', 'E-mail: SMTP user'],
    ['SMTP_PASSWORD', 'E-mail: SMTP password (SMTP_PASS also works)'],
    ['SMTP_FROM', 'E-mail: sender address'],
    ['APP_BASE_URL', 'Public https URL, used in e-mail links'],
    ['DB_POOL_MAX', 'Connections per server instance (default 3)'],
    ['DB_QUERY_TIMEOUT_MS', 'Longest one database query may take before the page gives up, in milliseconds (default 15000, 1000 to 120000)'],
    ['SECURITY_HASH_SECRET', 'Extra secret for hashing device ids'],
    ['SENTRY_DSN', 'Error reporting (future)'],
    ['SUPABASE_DB_CA_CERT', 'Supabase database CA certificate text (paste the whole -----BEGIN CERTIFICATE----- block). Needed for a verified TLS connection.'],
    ['SUPABASE_DB_CA_CERT_FILE', 'Optional local path to the Supabase database CA certificate file.'],
    ['HOME_EMAIL_DOMAIN', 'E-mail domain of the home university (for example university.edu); switches on the sign-up address suggestion'],
    ['CONTACT_EMAIL', 'Fallback contact e-mail until the admin sets one in Admin > Site pages'],
    ['CRON_SECRET', 'Secret used by the scheduled database backup route']
];

// Turns whatever was pasted into a dashboard (real new lines, literal \\n, one long line with spaces, base64 only,
// or wrapped in quotes) into a clean PEM text that Node's TLS accepts. Returns '' when no certificate is found.
export function normalizeCaCertificate(value) {
    if (typeof value !== 'string') return '';
    let text = value.trim().replace(/^["']|["']$/g, '').replace(/\\r/g, '').replace(/\\n/g, '\n').replace(/\r/g, '');
    const blocks = [...text.matchAll(/-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/g)].map(match => match[1]);
    const bodies = blocks.length ? blocks : (/^[A-Za-z0-9+/=\s]{100,}$/.test(text) ? [text] : []);
    return bodies
        .map(body => body.replace(/\s+/g, ''))
        .filter(body => /^[A-Za-z0-9+/]+={0,2}$/.test(body) && body.length > 100)
        .map(body => `-----BEGIN CERTIFICATE-----\n${body.match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`)
        .join('');
}

// Environment variable names sometimes arrive with stray spaces ("SUPABASE_HOST = value" pasted into a
// dashboard). Return a copy of the environment with trimmed names and values so the rest of the code never sees them.
export function cleanEnv(env = process.env) {
    const cleaned = {};
    for (const [key, value] of Object.entries(env)) {
        const name = key.trim();
        cleaned[name] = typeof value === 'string' ? value.trim() : value;
    }
    return cleaned;
}

// Fix the names and values inside process.env itself once at startup.
export function normalizeProcessEnv() {
    for (const [key, value] of Object.entries(process.env)) {
        const name = key.trim();
        const trimmed = typeof value === 'string' ? value.trim() : value;
        if (name !== key) { delete process.env[key]; process.env[name] = trimmed; }
        else if (trimmed !== value) process.env[name] = trimmed;
    }
}

export function isMailConfigured(env = process.env) {
    return Boolean(env.SMTP_HOST && env.SMTP_USER && (env.SMTP_PASSWORD || env.SMTP_PASS) && (env.SMTP_FROM || env.SMTP_USER));
}

// Which features are on, based only on what is set. Names only - never values.
export function featureStatus(env = process.env) {
    return {
        database: Boolean(env.SUPABASE_DB_CONNECTION_STRING || env.SUPABASE_DB_URL || env.DATABASE_URL),
        adminLogin: Boolean(env.ADMIN_USERNAME && env.ADMIN_PASSWORD),
        developerLogin: Boolean(env.DEV_USERNAME && env.DEV_PASSWORD && env.DEV_VERIFY_TOKEN),
        redis: Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN),
        supportChatDatabase: Boolean(env.MONGODB_CONNECTION_STRING || env.MONGODB_URI),
        mail: isMailConfigured(env),
        developerEmailCode: Boolean(env.DEV_EMAIL) && isMailConfigured(env)
    };
}

// Names and set/unset state of every known variable. Values are never included.
export function envReport(env = process.env) {
    const row = ([name, purpose], required) => ({ name, purpose, required, set: Boolean(env[name]) });
    return [...REQUIRED_ENV.map(item => row(item, true)), ...OPTIONAL_ENV.map(item => row(item, false))];
}

export function checkConfig(env = process.env) {
    const warnings = [];
    const connection = env.SUPABASE_DB_CONNECTION_STRING || env.SUPABASE_DB_URL || env.DATABASE_URL;
    if (!connection) warnings.push('No database connection string (SUPABASE_DB_CONNECTION_STRING). Student accounts will not work.');
    else if (/pooler\.supabase\.com:5432/.test(connection) && env.VERCEL) {
        warnings.push('Supabase pooler is on port 5432. On Vercel use the transaction pooler (port 6543) to keep the server fast.');
    }
    if (!env.MONGODB_CONNECTION_STRING && !env.MONGODB_URI) warnings.push('MONGODB_CONNECTION_STRING is not set. The support chat is stored in MongoDB, so it will not work until it is added.');
    if (!env.ADMIN_USERNAME || !env.ADMIN_PASSWORD) warnings.push('ADMIN_USERNAME / ADMIN_PASSWORD are not set. Nobody can sign in to /team/admin.');
    else if (env.ADMIN_PASSWORD.length < 12) warnings.push('ADMIN_PASSWORD is shorter than 12 characters.');
    if (env.DEV_PASSWORD && env.ADMIN_PASSWORD && env.DEV_PASSWORD === env.ADMIN_PASSWORD) warnings.push('DEV_PASSWORD must differ from ADMIN_PASSWORD.');
    const caValue = env.SUPABASE_DB_CA_CERT || env.SUPABASE_DB_CA_CERT_FILE;
    if (connection && /supabase\.(co|com)/i.test(connection) && !caValue) {
        warnings.push('SUPABASE_DB_CA_CERT is not set (SUPABASE_DB_CA_CERT_FILE may also be used). Add the Supabase CA certificate for verified TLS.');
    } else if (env.SUPABASE_DB_CA_CERT && !normalizeCaCertificate(env.SUPABASE_DB_CA_CERT)) {
        warnings.push('SUPABASE_DB_CA_CERT is set but does not contain a readable certificate. Paste the whole -----BEGIN CERTIFICATE----- ... -----END CERTIFICATE----- block.');
    }
    if (env.SUPABASE_ANON_KEY) warnings.push('SUPABASE_ANON_KEY is set but this app never uses it. Remove it from the environment.');

    const smtpKeys = ['SMTP_HOST', 'SMTP_USER', 'SMTP_FROM'].filter(name => env[name]).length + (env.SMTP_PASSWORD || env.SMTP_PASS ? 1 : 0);
    if (smtpKeys > 0 && !isMailConfigured(env)) {
        warnings.push('E-mail is partly configured (SMTP_HOST, SMTP_USER, SMTP_PASSWORD are all needed). E-mail stays OFF; sign-ups fall back to admin approval.');
    }
    if (isMailConfigured(env) && env.VERCEL && !env.APP_BASE_URL) warnings.push('APP_BASE_URL is not set, so e-mail links will use the Vercel preview URL.');
    if (env.DEV_EMAIL && !isMailConfigured(env)) warnings.push('DEV_EMAIL is set but SMTP is not configured. Developer sign-in will use the verification token only.');
    if ((env.DEV_USERNAME || env.DEV_PASSWORD || env.DEV_VERIFY_TOKEN)
        && !(env.DEV_USERNAME && env.DEV_PASSWORD && env.DEV_VERIFY_TOKEN)) {
        warnings.push('Developer console needs DEV_USERNAME, DEV_PASSWORD and DEV_VERIFY_TOKEN together; it stays locked until all three are set.');
    }
    if (Boolean(env.UPSTASH_REDIS_REST_URL) !== Boolean(env.UPSTASH_REDIS_REST_TOKEN)) {
        warnings.push('UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must both be set to use Redis.');
    }
    return warnings;
}
