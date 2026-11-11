// How long one Postgres query may take before the caller gives up, so a slow query fails fast
// (the visitor sees the themed error page with a request id) instead of the page hanging.
// DB_QUERY_TIMEOUT_MS: default 15000, kept between 1000 and 120000.
// This is a CLIENT side limit (node-pg `query_timeout`) on purpose. A server side `statement_timeout` would be sent as a
// start-up parameter, and the Supabase transaction pooler (port 6543, the one ARCHITECTURE.md tells you to use) may refuse that.
// The developer SQL console still sets its own `SET LOCAL statement_timeout` inside its transaction.
export function dbTimeouts(env = process.env) {
    const asked = Number(env.DB_QUERY_TIMEOUT_MS);
    const query = Number.isFinite(asked) && asked > 0 ? Math.min(Math.max(Math.round(asked), 1000), 120000) : 15000;
    return {
        query_timeout: query,
        connectionTimeoutMillis: 10000,
        idleTimeoutMillis: 10000
    };
}
