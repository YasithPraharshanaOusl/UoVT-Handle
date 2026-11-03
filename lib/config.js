// One place that reads and checks environment variables when the server starts.
// A problem is printed once, clearly, at startup instead of showing up later as a confusing page error.
export function checkConfig(env = process.env) {
    const warnings = [];
    const connection = env.SUPABASE_DB_CONNECTION_STRING || env.SUPABASE_DB_URL || env.DATABASE_URL;
    if (!connection) warnings.push('No database connection string (SUPABASE_DB_CONNECTION_STRING). Student accounts will not work.');
    else if (/pooler\.supabase\.com:5432/.test(connection) && env.VERCEL) {
        warnings.push('Supabase pooler is on port 5432. On Vercel use the transaction pooler (port 6543) to keep the server fast.');
    }
    if (!env.ADMIN_USERNAME || !env.ADMIN_PASSWORD) warnings.push('ADMIN_USERNAME / ADMIN_PASSWORD are not set. Nobody can sign in to /admin.');
    else if (env.ADMIN_PASSWORD.length < 12) warnings.push('ADMIN_PASSWORD is shorter than 12 characters.');
    if (env.DEV_PASSWORD && env.ADMIN_PASSWORD && env.DEV_PASSWORD === env.ADMIN_PASSWORD) warnings.push('DEV_PASSWORD must differ from ADMIN_PASSWORD.');
    if (env.SUPABASE_ANON_KEY) warnings.push('SUPABASE_ANON_KEY is set but this app never uses it. Remove it from the environment.');
    if (env.VERCEL && !env.APP_BASE_URL) warnings.push('APP_BASE_URL is not set, so verification and password-reset emails cannot be sent.');
    return warnings;
}
