import test from 'node:test';
import assert from 'node:assert/strict';
import { createTranslationStore } from '../lib/translation-store.js';

for (const [label, remove] of [
    ['single', store => store.deleteTranslation(1)],
    ['bulk', store => store.deleteTranslations([1])]
]) {
    test(`${label} deletion invalidates the cached published translation map`, async () => {
        const cached = new Map();
        let rows = [{ source_text: 'Welcome', translated_text: 'සාදරයෙන් පිළිගනිමු' }];
        const store = createTranslationStore({
            getPool: () => ({ query: async sql => {
                if (sql.includes('DELETE FROM portal_translations')) {
                    const rowCount = rows.length;
                    rows = [];
                    return { rowCount, rows: [] };
                }
                return { rows };
            } }),
            memo: async (key, _, load) => {
                if (!cached.has(key)) cached.set(key, await load());
                return cached.get(key);
            },
            translationSeconds: 60,
            clearMemo: () => cached.clear()
        });
        assert.equal((await store.getTranslationMap('si')).length, 1);
        await remove(store);
        assert.deepEqual(await store.getTranslationMap('si'), []);
    });
}
