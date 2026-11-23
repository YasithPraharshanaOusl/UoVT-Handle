// The sentence under the sign-up e-mail box, told truthfully: it says "we send a verification link" only when this site can really
// send e-mail (SMTP keys set) and verification is switched on. Otherwise it asks for a correct address and warns that, once e-mail is
// switched on, the student may have to verify it before using the system. Pure: no page, no database.

export const EMAIL_NOTICES = Object.freeze({
    // Mail works and the admin asked for verification: a real link is sent and signing in waits for it.
    verify: '<strong>Important:</strong> we send a verification link to this university e-mail address, and you must verify it before you can sign in. Please enter your correct university address that you can open.',
    // Mail works, verification is off: the university e-mail is the official address; a forgotten password is sent to the recovery e-mail below.
    plain: 'Please enter your correct university e-mail address. UoVT students: your index number followed by @uovt.ac.lk.',
    // No mail system is connected yet: nothing is sent now, but this can change.
    future: '<strong>Important:</strong> please enter your correct university e-mail address. No verification e-mail is sent at the moment, but in future you may be asked to verify this address before you can use the system.'
});

/** 'verify' | 'plain' | 'future' from the two facts the page needs. */
export function emailNoticeMode({ mailReady = false, verificationRequired = false } = {}) {
    if (!mailReady) return 'future';
    return verificationRequired ? 'verify' : 'plain';
}

/** The sign-up markup with the e-mail help sentence of that mode (unknown mode: the markup is left as it is). */
export function fillEmailHelp(markup, mode) {
    const text = EMAIL_NOTICES[mode];
    if (!text) return markup;
    return String(markup).replace(/(<small id="email-help"[^>]*>)[\s\S]*?(<\/small>)/, (all, open, close) => `${open}${text}${close}`);
}
