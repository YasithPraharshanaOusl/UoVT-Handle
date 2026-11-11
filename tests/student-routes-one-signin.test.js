// The older student routes use the same sign-in rule as the account pages (no database, no express: stand-ins).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerPublicApi } from '../api/public.js';
import { registerBirthdayApi } from '../api/birthday.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const ROUTES = [
    ['post', '/api/resource-rating', { resourceId: 5, helpful: true }, 'rateResource'],
    ['post', '/api/student-pins', { resourceId: 5 }, 'pinStudentResource'],
    ['delete', '/api/student-pins', { resourceId: 5 }, 'unpinStudentResource'],
    ['post', '/api/resource-click', { resourceId: 5 }, 'recordResourceClick'],
    ['post', '/api/announcements/:id/dismiss', {}, 'dismissAnnouncement']
];

function build({ verified, mail }) {
    const calls = [];
    const note = name => async () => { calls.push(name); return { resource_id: 5 }; };
    const store = {
        initialize: async () => {},
        getSession: async token => (token === 'good' ? 'nimal' : null),
        getSystemSettings: async () => ({ emailVerificationRequired: true, featureResourceDownloads: true }),
        findUser: async () => ({ username: 'nimal', emailVerified: verified }),
        getStudentProfile: async () => ({ department_id: 2, date_of_birth: '2000-01-01', display_name: 'Nimal' }),
        getStudentPins: async () => [],
        getResourceRating: async () => ({ helpful: 1, not_helpful: 0, total: 1 }),
        rateResource: note('rateResource'), pinStudentResource: note('pinStudentResource'), unpinStudentResource: note('unpinStudentResource'),
        recordResourceClick: note('recordResourceClick'), dismissAnnouncement: note('dismissAnnouncement')
    };
    const handlers = {};
    const reg = method => (path, handler) => { handlers[method + ' ' + path] = handler; };
    const app = {
        locals: { portalStore: store, mailService: mail ? { isConfigured: () => true } : undefined, security: {} },
        get: reg('get'), post: reg('post'), delete: reg('delete')
    };
    registerPublicApi(app);
    registerBirthdayApi(app);
    const call = async (key, cookie, body = {}) => {
        const out = { status: 200, body: undefined };
        const res = { setHeader() {}, set() {}, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; }, end() { return res; } };
        await handlers[key]({ headers: { cookie }, body, params: { id: '3' }, query: {}, secure: true, app }, res);
        return out;
    };
    return { calls, call };
}

for (const [method, path, body, write] of ROUTES) {
    test(`${method.toUpperCase()} ${path}: an unverified e-mail is refused (401) and nothing is written`, async () => {
        const { call, calls } = build({ verified: false, mail: true });
        assert.equal((await call(`${method} ${path}`, 'sessionToken=good', body)).status, 401);
        assert.equal((await call(`${method} ${path}`, '', body)).status, 401, 'no cookie');
        assert.equal((await call(`${method} ${path}`, 'sessionToken=wrong', body)).status, 401, 'wrong token');
        assert.deepEqual(calls, []);
    });
    test(`${method.toUpperCase()} ${path}: a verified account (or a site with no mail service) gets in`, async () => {
        for (const options of [{ verified: true, mail: true }, { verified: false, mail: false }]) {
            const { call, calls } = build(options);
            const answer = await call(`${method} ${path}`, 'sessionToken=good', body);
            assert.notEqual(answer.status, 401, JSON.stringify(options));
            assert.ok(calls.includes(write), `${write} ${JSON.stringify(options)}`);
        }
    });
}

test('GET /api/birthday: an unverified account is shown as not signed in; a verified one is signed in', async () => {
    const unverified = await build({ verified: false, mail: true }).call('get /api/birthday', 'sessionToken=good');
    assert.equal(unverified.body.signedIn, false);
    assert.equal(unverified.body.birthday, false);
    const verified = await build({ verified: true, mail: true }).call('get /api/birthday', 'sessionToken=good');
    assert.equal(verified.body.signedIn, true);
    const noMail = await build({ verified: false, mail: false }).call('get /api/birthday', 'sessionToken=good');
    assert.equal(noMail.body.signedIn, true);
});

test('no student route reads the session table by itself any more', () => {
    for (const file of ['api/public.js', 'api/birthday.js']) {
        assert.ok(!/getSession\(/.test(read(file)), file);
        assert.ok(read(file).includes('getSessionUsername'), file);
    }
});
