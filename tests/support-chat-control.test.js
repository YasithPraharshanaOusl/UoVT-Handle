import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { MAX_PAUSE_MINUTES, PAUSE_CHOICES, parsePauseMinutes, pauseEndsAt, activePauseUntil, remainingText, chatState } from '../lib/support-chat-pause.js';
import { can, rolesFor } from '../lib/permissions.js';
import { ADMIN_LINKS } from '../lib/admin-ui.js';

const NOW = Date.parse('2026-11-11T10:00:00.000Z');
const read = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('pause minutes: whole minutes only, 1 to 7 days', () => {
    assert.equal(parsePauseMinutes('15'), 15);
    assert.equal(parsePauseMinutes(60), 60);
    assert.equal(parsePauseMinutes(String(MAX_PAUSE_MINUTES)), MAX_PAUSE_MINUTES);
    for (const bad of ['0', '-5', '1e1', ' 7 ', '7 ', '1.5', '', 'abc', true, [5], { a: 1 }, null, undefined, 1.5, '10081', '999999'])
        assert.equal(parsePauseMinutes(bad), null, String(bad));
    assert.ok(PAUSE_CHOICES.every(choice => parsePauseMinutes(choice.minutes) === choice.minutes));
});

test('pause end: one ISO time, read back only while it is ahead', () => {
    const until = pauseEndsAt(30, NOW);
    assert.equal(until, '2026-11-11T10:30:00.000Z');
    assert.equal(pauseEndsAt('abc', NOW), null);
    assert.equal(activePauseUntil(until, NOW), until);
    assert.equal(activePauseUntil(until, NOW + 31 * 60000), null, 'ended pause is not active');
    assert.equal(activePauseUntil('2026-11-11T10:00:00.000Z', NOW), null, 'now is already over');
    for (const bad of ['', 'tomorrow', '2026-11-11', null, undefined, 5, {}, '2030-01-01T00:00:00.000Z', '2026-11-11T10:30:00+05:30'])
        assert.equal(activePauseUntil(bad, NOW), null, String(bad));
});

test('time left is time-zone free and plain', () => {
    assert.equal(remainingText('2026-11-11T10:01:00.000Z', NOW), '1 minute');
    assert.equal(remainingText('2026-11-11T10:45:00.000Z', NOW), '45 minutes');
    assert.equal(remainingText('2026-11-11T11:00:00.000Z', NOW), 'about 1 hour');
    assert.equal(remainingText('2026-11-11T14:00:00.000Z', NOW), 'about 4 hours');
    assert.equal(remainingText('2026-11-14T10:00:00.000Z', NOW), 'about 3 days');
});

test('state: switched off wins, then a live pause, else open', () => {
    const until = pauseEndsAt(60, NOW);
    assert.equal(chatState({}, NOW).state, 'on');
    assert.equal(chatState({ pausedUntil: until }, NOW).state, 'paused');
    assert.match(chatState({ pausedUntil: until }, NOW).text, /comes back by itself in about 1 hour/);
    assert.equal(chatState({ pausedUntil: until }, NOW + 61 * 60000).state, 'on', 'a pause ends by itself');
    assert.equal(chatState({ switchedOff: true, pausedUntil: until }, NOW).state, 'off');
    assert.equal(chatState(undefined, NOW).state, 'on');
});

test('only the admin may control the chat; the page asks the table and sits in the admin menu', () => {
    assert.deepEqual(rolesFor('admin.supportchat.control'), ['admin']);
    for (const role of ['student', 'representative', 'support', 'developer']) assert.equal(can(role, 'admin.supportchat.control'), false, role);
    const page = read('pages/team/admin/chat-control.jsx');
    assert.match(page, /adminMay\(req, store, 'admin\.supportchat\.control'\)/);
    assert.ok(ADMIN_LINKS.some(link => link.id === 'chatcontrol' && link.href === '/team/admin/chat-control' && link.group === 'communication'));
    assert.match(read('server.js'), /'chat-control': 'team\/admin\/chat-control'/);
});

test('the page keeps the admin inside the admin panel and records each change', () => {
    const page = read('pages/team/admin/chat-control.jsx');
    assert.doesNotMatch(page, /\/team\/support/, 'no link into the support workspace');
    assert.match(page, /recordSecurityEvent\(\{ eventType: 'support_chat_control'/);
    assert.match(page, /parsePauseMinutes\(req\.body\?\.minutes\)/);
    assert.match(page, /\?error=minutes/);
    assert.doesNotMatch(page, /innerHTML/);
});

test('the store ends a pause by itself and the status route tells the widget', () => {
    const store = read('lib/support-store.js');
    assert.match(store, /support_chat_paused_until/);
    assert.match(store, /function withPause\(base\)/);
    assert.match(store, /chatEnabled: base\.chatSwitchedOff \? false : !until/);
    const api = read('api/support.js');
    assert.match(api, /pausedUntil: settings\.chatPausedUntil \|\| null/);
    assert.match(api, /Support chat is paused for a while/);
    const widget = read('pages/js/support-widget.js');
    assert.match(widget, /payload\.enabled !== true && payload\.pausedUntil/);
});

test('the old bot page no longer undoes a pause by accident', () => {
    const bot = read('pages/team/support/bot.jsx');
    assert.match(bot, /switchChanged/);
    assert.match(bot, /before\.chatSwitchedOff/);
    assert.match(bot, /value="paused"/, 'a running pause is its own choice in the form, so saving the page does not end it');
});

test('new admin styles use tokens only and the admin CSS stays inside the 40 KB budget', () => {
    const css = read('pages/css/admin-calm.css');
    const block = css.slice(css.indexOf('/* Support chat control'));
    assert.doesNotMatch(block, /#[0-9a-fA-F]{3,8}\b/);
    const total = ['tokens.css', 'global.css', 'theme.css', 'admin.css', 'admin-polish.css', 'admin-a11y.css', 'admin-calm.css']
        .filter(name => fs.existsSync(new URL(`../pages/css/${name}`, import.meta.url)))
        .reduce((sum, name) => sum + zlib.gzipSync(read(`pages/css/${name}`)).length, 0);
    assert.ok(total < 40 * 1024, `admin CSS is ${(total / 1024).toFixed(1)} KB gzip`);
});
