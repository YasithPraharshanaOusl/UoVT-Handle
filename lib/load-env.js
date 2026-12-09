// Loads the settings at start-up, in this order of strength: real environment variables, ullms.conf, .env.local, .env.
// (A name that is already set is never replaced, so the first source to set a name wins.) Used by server.js and the scripts.
import path from 'node:path';
import dotenv from 'dotenv';
import { loadConfFile } from './conf-file.js';

export function loadEnvFiles(root, { log = console } = {}) {
    const conf = loadConfFile({ root, log });
    dotenv.config({ path: path.join(root, '.env.local') });
    dotenv.config({ path: path.join(root, '.env') });
    return conf;
}
