// "Plug and play" for development: when the server starts on your own computer and the database has no ULLMS tables yet, build them from
// database/install/<engine> (the same thing `npm run setup:db` does). It never drops or changes a table that exists: the install files are
// CREATE ... IF NOT EXISTS, and nothing runs when portal_users already answers.
// Off in production and on Vercel (a hosted database is built on purpose with `npm run setup:db`); DB_AUTO_SETUP=off turns it off, =on forces it.
import { createDatabase } from '../database/index.js';

export function autoSetupWanted(env = process.env) {
    const choice = String(env.DB_AUTO_SETUP || '').trim().toLowerCase();
    if (/^(off|false|0|no)$/.test(choice)) return false;
    if (/^(on|true|1|yes)$/.test(choice)) return true;
    return !(env.NODE_ENV === 'production' || env.VERCEL);
}

/** Returns 'skipped' | 'ready' | 'built' | 'failed'. Never throws: the server still starts and the pages explain what is missing. */
export async function autoSetupDatabase({ env = process.env, log = console, db = createDatabase({ env, log }) } = {}) {
    if (!autoSetupWanted(env)) return 'skipped';
    try {
        if (!db.isConfigured()) return 'skipped';
        let present = true;
        try { await db.query('SELECT 1 FROM portal_users LIMIT 1'); } catch { present = false; }
        if (present) return 'ready';
        log.log?.('No ULLMS tables found: building them from database/install (DB_AUTO_SETUP=off stops this).');
        await db.setup();
        log.log?.(`Database ready: ${await db.tableCount()} tables.`);
        return 'built';
    } catch (error) {
        log.error?.(`Could not build the tables automatically (${error.code || error.message}). Run: npm run setup:db`);
        return 'failed';
    } finally {
        await db.close().catch(() => {});
    }
}
