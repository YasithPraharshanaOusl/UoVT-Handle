// Writes the starter default rows (faculties, departments, degree courses) into supabase/schema.sql between the two marker lines.
// Edit the list in lib/starter-degree-seed.js, then run:  node scripts/build-starter-seed-sql.js
import { readFileSync, writeFileSync } from 'node:fs';
import { SEED_SQL_BEGIN, SEED_SQL_END, starterSeedBlock } from '../lib/starter-degree-seed-sql.js';

const path = new URL('../supabase/schema.sql', import.meta.url);
let text = readFileSync(path, 'utf8');
const start = text.indexOf(SEED_SQL_BEGIN);
const end = text.indexOf(SEED_SQL_END);
if (start !== -1 && end !== -1) {
    text = text.slice(0, start) + starterSeedBlock() + text.slice(end + SEED_SQL_END.length);
} else {
    const anchor = "INSERT INTO public.portal_migrations (migration_id) VALUES ('platform-schema-v25')";
    const at = text.indexOf(anchor);
    if (at === -1) throw new Error('Marker lines and the migration line are both missing in supabase/schema.sql');
    text = `${text.slice(0, at)}${starterSeedBlock()}\n\n${text.slice(at)}`;
}
writeFileSync(path, text);
console.log('supabase/schema.sql: starter default list written.');
