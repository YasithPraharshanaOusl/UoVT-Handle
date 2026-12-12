// Tests for CTL-02 (per-student chat block), CTL-04 (student people states), CTL-05 (representative states), CTL-06 (support staff inside admin panel).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { resolvePersonState, validateEraseConfirmation, guardActorChange } from '../lib/people-state.js';
import { createSupportChatBlockStore } from '../lib/support-chat-block-store.js';
import { ADMIN_LINKS } from '../lib/admin-ui.js';

const NOW = Date.parse('2026-12-12T10:00:00.000Z');
const read = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('lib/people-state: resolves all five states cleanly and lifts expired timed blocks', () => {
    assert.equal(resolvePersonState(null).state, 'erased');
    assert.equal(resolvePersonState({ removed_at: '2026-12-01T00:00:00Z' }, NOW).state, 'removed');
    assert.equal(resolvePersonState({ blocked_permanent: true }, NOW).state, 'blocked_permanent');
    assert.equal(resolvePersonState({ blocked_until: '2026-12-20T00:00:00Z' }, NOW).state, 'blocked_until');
    assert.equal(resolvePersonState({ blocked_until: '2026-12-01T00:00:00Z' }, NOW).state, 'active');
    assert.equal(resolvePersonState({ active: false }, NOW).state, 'disabled');
    assert.equal(resolvePersonState({ active: true }, NOW).state, 'active');
});

test('lib/people-state: typed confirmation and self / last-admin protection', () => {
    assert.equal(validateEraseConfirmation('ERASE'), true);
    assert.equal(validateEraseConfirmation(' erase '), true);
    assert.equal(validateEraseConfirmation('nimal', 'nimal'), true);
    assert.equal(validateEraseConfirmation('wrong', 'nimal'), false);

    assert.equal(guardActorChange({ actor: 'admin', target: 'ADMIN' }).ok, false);
    assert.equal(guardActorChange({ actor: 'admin', target: 'nimal', activeAdminCount: 1, targetIsAdmin: true }).ok, false);
    assert.equal(guardActorChange({ actor: 'admin', target: 'nimal', activeAdminCount: 2, targetIsAdmin: true }).ok, true);
});

test('CTL-02: support chat block store validates username, duration, and lists/unblocks blocked students', async () => {
    const queries = [];
    const pool = {
        async query(sql, params) {
            queries.push({ sql: sql.trim().replace(/\s+/g, ' '), params });
            if (/FROM portal_users WHERE LOWER/.test(sql)) return { rows: params[0] === 'kasun' ? [{ username: 'kasun' }] : [], rowCount: params[0] === 'kasun' ? 1 : 0 };
            if (/DELETE FROM portal_support_chat_blocks WHERE LOWER/.test(sql)) return { rows: [{ username: 'kasun' }], rowCount: 1 };
            return { rows: [], rowCount: 0 };
        }
    };
    const store = createSupportChatBlockStore({ getPool: () => pool, ensurePlatformSchema: async () => {} });
    const badUser = await store.blockStudentChat('ghost', { days: 7 }, 'boss');
    assert.equal(badUser.ok, false);
    const badDays = await store.blockStudentChat('kasun', { days: 9999 }, 'boss');
    assert.equal(badDays.ok, false);
    const blocked = await store.blockStudentChat('kasun', { days: 7, reason: 'spam' }, 'boss');
    assert.equal(blocked.ok, true);
    assert.equal(blocked.permanent, false);
    assert.ok(queries.some(q => /INSERT INTO portal_support_chat_blocks/.test(q.sql)));
    assert.equal(await store.unblockStudentChat('kasun'), true);
});

test('CTL-02 / CTL-04 / CTL-05 / CTL-06 wiring: routes, guards, no /team/support links, typed ERASE', () => {
    assert.ok(ADMIN_LINKS.some(l => l.id === 'staff' && l.href === '/team/admin/support-staff'));
    assert.match(read('server.js'), /'support-staff':\s*'team\/admin\/support-staff'/);

    const staffPage = read('pages/team/admin/support-staff.jsx');
    assert.match(staffPage, /adminMay\(req, store, 'support\.staff\.manage'\)/);
    assert.match(staffPage, /confirmErase/);
    assert.ok(!staffPage.includes('/team/support/'), 'support-staff stays in admin');

    const chatCtrl = read('pages/team/admin/chat-control.jsx');
    assert.doesNotMatch(chatCtrl, /\/team\/support/);
    assert.match(chatCtrl, /blockStudentChat/);

    const usersPage = read('pages/team/admin/users.jsx');
    assert.match(usersPage, /block-chat/);
    assert.match(usersPage, /remove-account/);
    assert.match(usersPage, /reset-account/);
    assert.match(usersPage, /erase-account/);

    const repPage = read('pages/team/admin/representatives.jsx');
    assert.match(repPage, /setRepresentativeState/);
    assert.match(repPage, /eraseRepresentative/);

    const supportApi = read('api/support.js');
    assert.match(supportApi, /getStudentChatBlock/);
    assert.match(supportApi, /chatBlocked: true/);
});
