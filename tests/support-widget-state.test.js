// Tests for: the student support chat panel (pages/js/support-widget.js) and the bot's small-talk replies.
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { smallTalkReply, matchKnowledgeBase, planBotReply } from '../lib/support-chat-rules.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');

test('small talk: a greeting, thanks or goodbye gets a kind answer and is not a "no answer" miss', () => {
    for (const text of ['hi', 'Hello!', 'hey there', 'thanks', 'Thank you', 'ayubowan', 'bye']) assert.ok(smallTalkReply(text), text);
    assert.match(smallTalkReply('thanks'), /welcome/i);
});

test('small talk: real questions and long messages are left to the knowledge base and the team', () => {
    for (const text of ['', '   ', 'hi i cannot login to my account', 'my link is broken', 'history of rome']) assert.equal(smallTalkReply(text), null, text);
});

test('small talk never hides a knowledge-base answer (the knowledge base is tried first in planBotReply)', () => {
    const kb = [{ id: 1, keywords: 'forgot password', answer: 'Use the reset link.', enabled: true }];
    assert.ok(matchKnowledgeBase('hi forgot password', kb));
    assert.equal(planBotReply('hi forgot password', kb).type, 'answer');
    assert.equal(planBotReply('hi', kb).type, 'small');
    const rules = read('lib/support-chat-rules.js');
    const plan = rules.slice(rules.indexOf('export function planBotReply'));
    assert.ok(plan.indexOf('rankKnowledge(text, entries)') < plan.indexOf('smallTalkReply(text)'), 'knowledge base first');
    const api = read('api/support.js');
    assert.ok(api.includes('planBotReply(text, kb)'), 'the API asks planBotReply');
    assert.ok(api.indexOf("plan.type === 'small'") < api.indexOf('support.recordMiss(text)'), 'small talk before the miss is recorded');
});

test('widget: everything on screen comes from render(); the old dead ends are gone', () => {
    const widget = read('pages/js/support-widget.js');
    assert.match(widget, /function render\(\)/);
    assert.ok(!widget.includes('window.confirm'), 'End chat asks inside the panel, not with a browser dialog');
    assert.match(widget, /data-support-new/, 'a closed chat has a "Start a new chat" button');
    assert.match(widget, /support\.dismissed/, 'a chat the person left stays left');
    assert.match(widget, /if \(support\.polling\) \{ support\.again = true; return; \}/, 'one poll at a time');
    assert.match(widget, /<textarea data-support-input/, 'a long message can be written, Enter sends, Shift+Enter makes a new line');
    // the topic list and the e-mail field are hidden by render() from the state, never forced visible by the status check
    assert.ok(!/supportCategory\.hidden = false/.test(widget));
});

test('widget stylesheet: the panel, the new-message badge and the hidden attribute are all handled', () => {
    const css = read('pages/css/support-widget.css');
    assert.ok(css.includes('.support-panel [hidden] { display: none !important; }'), 'a rule with display can never beat the hidden attribute');
    assert.ok(css.includes('.support-bot-trigger[data-unread]::after'));
    assert.ok(css.includes('html[data-theme="dark"] .support-msg') && css.includes('.support-confirm'));
});
