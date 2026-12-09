// Builds the tables in an EMPTY database (run once for a new database, local or hosted):   npm run setup:db
// The work is done by the database module (database/cli.js); this wrapper only loads ullms.conf / .env.local / .env first.
// Other commands:  npm run setup:db -- check     (connect and show the server version)     npm run setup:db -- describe     (what is set, no password)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvFiles } from '../lib/load-env.js';
import { runCli } from '../database/cli.js';

loadEnvFiles(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
process.exitCode = await runCli(process.argv.slice(2));
