// Command line of the database module:   node database/cli.js setup | check | describe
//   setup     builds the tables in an EMPTY database from the SQL files in database/install/<engine>/ (safe to run again)
//   check     connects and prints the engine, the server version and how long the answer took
//   describe  prints what is set (engine, host, port, database name, TLS): never a password
// The app's `npm run setup:db` loads ullms.conf / .env first and then calls runCli().
import { createDatabase, describeConnection } from './index.js';


export async function runCli(argv = process.argv.slice(2), { env = process.env, out = console.log, err = console.error } = {}) {
    const command = argv[0] || 'setup';
    const db = createDatabase({ env });
    try {
        if (command === 'describe') { out(JSON.stringify(describeConnection(env), null, 2)); return 0; }
        if (!db.isConfigured()) { err('No database is set. Add DB_ENGINE, DATABASE_URL (or DB_HOST, DB_NAME, DB_USER, DB_PASSWORD) to ullms.conf or .env.local first (see ullms.conf.example).'); return 2; }
        if (command === 'check') {
            const health = await db.health();
            out(health.ok ? `OK: ${health.engine} ${health.version} (${health.ms} ms)` : `Not reachable: ${health.error}`);
            return health.ok ? 0 : 1;
        }
        if (command === 'setup') {
            await db.setup();
            const tables = await db.tableCount();
            out(`Done. The database has ${tables} tables. Start the website with: npm run dev`);
            return 0;
        }
        err(`Unknown command "${command}". Use setup, check or describe.`);
        return 2;
    } catch (error) {
        err('Could not build the tables:', error.code || '', error.message);
        return 1;
    } finally {
        await db.close().catch(() => {});
    }
}

// `node database/cli.js setup` run directly (no ullms.conf / .env loading here: the module reads the environment only).
import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await runCli();
