// Puts the admin or the developer back to the default sign-in from .env (the stored row is deleted).
// Use it when the details are lost. Run on the machine that has the .env:   npm run reset:staff -- admin   (or developer)
// The next sign-in uses the .env values and must choose new details. Add --yes to skip the question.
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { createPortalStore } from '../lib/portal-store.js';
import { loadEnvFiles } from '../lib/load-env.js';

loadEnvFiles(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const role = process.argv[2];
if (!['admin', 'developer'].includes(role)) {
    console.error('Usage: npm run reset:staff -- admin|developer [--yes]');
    process.exit(2);
}
if (!process.argv.includes('--yes')) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(`Type ${role.toUpperCase()} to reset the ${role} sign-in to the .env default: `);
    rl.close();
    if (answer.trim() !== role.toUpperCase()) { console.error('Nothing changed.'); process.exit(1); }
}
const store = createPortalStore();
try {
    await store.initialize();
    const removed = await store.staffCredentials.reset(role);
    const name = process.env[role === 'admin' ? 'ADMIN_USERNAME' : 'DEV_USERNAME'];
    await store.recordSecurityEvent({ eventType: `${role}_credentials_reset`, severity: 'warning', actor: 'command line', detail: `The ${role} sign-in details were reset to the server defaults from the command line.` });
    console.log(removed ? `Reset. ${role} now signs in with ${name || 'the .env values'} and must choose new details.` : `Nothing to reset: the ${role} already uses the .env defaults.`);
} finally {
    process.exit(0);
}
