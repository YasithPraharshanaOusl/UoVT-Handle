// The sentence under the sign-up e-mail box must not promise a verification link the site cannot send.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EMAIL_NOTICES, emailNoticeMode, fillEmailHelp } from '../lib/signup-email-notice.js';

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('the mode follows what the site can really do', () => {
    assert.equal(emailNoticeMode({ mailReady: true, verificationRequired: true }), 'verify');
    assert.equal(emailNoticeMode({ mailReady: true, verificationRequired: false }), 'plain');
    assert.equal(emailNoticeMode({ mailReady: false, verificationRequired: true }), 'future', 'no mail system: never promise a link');
    assert.equal(emailNoticeMode({ mailReady: false, verificationRequired: false }), 'future');
    assert.equal(emailNoticeMode(), 'future');
});

test('only the "verify" sentence says a link is sent; the others ask for a correct address', () => {
    assert.match(EMAIL_NOTICES.verify, /we send a verification link/i);
    assert.match(EMAIL_NOTICES.verify, /must verify it before you can sign in/i);
    for (const mode of ['plain', 'future']) assert.doesNotMatch(EMAIL_NOTICES[mode], /we send a verification link/i, mode);
    for (const mode of Object.keys(EMAIL_NOTICES)) assert.match(EMAIL_NOTICES[mode], /correct/i, `${mode} asks for correct information`);
    assert.match(EMAIL_NOTICES.future, /in future you may be asked to verify/i, 'the warning for when e-mail is switched on');
    assert.match(EMAIL_NOTICES.future, /No verification e-mail is sent at the moment/);
});

test('the sign-up markup gets the sentence of its mode, and is left alone for an unknown mode', () => {
    const markup = read('component/signup.comp.jsx');
    assert.match(markup, /data-email-help/);
    const filled = fillEmailHelp(markup, 'verify');
    assert.match(filled, /id="email-help" class="field-help" data-email-help><strong>Important:<\/strong> we send a verification link/);
    assert.doesNotMatch(filled, /Please enter your correct e-mail address\.<\/small>/, 'the default sentence is replaced');
    assert.equal(fillEmailHelp(markup, undefined), markup);
    assert.equal(fillEmailHelp(markup, 'nope'), markup);
    assert.doesNotMatch(markup, /We send your verification link here/, 'the old sentence that always promised a link is gone');
});

test('the sign-up route works the mode out for every render of the page', () => {
    const source = read('pages/account.jsx');
    assert.match(source, /res\.locals\.emailNoticeMode = emailNoticeMode\(/);
    assert.match(source, /noticeSettings\.mailFallback !== true && Boolean\(req\.app\.locals\.mailService\?\.isConfigured\?\.\(\)\)/);
    assert.match(source, /fillEmailHelp\(`<signup\.comp><\/signup\.comp>`, res\.locals\?\.emailNoticeMode\)/);
});
