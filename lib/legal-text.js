// The words of the Privacy Notice and the Terms of use, and the date they were last changed, in one place.
// - pages/privacy.jsx and pages/terms.jsx draw the pages from these lists (lib/legal-page.js),
// - lib/site-phrases.js builds the translator's phrase list from them, so a changed sentence is translatable at once,
// - the sign-up form records TERMS_VERSION with each account.
// When you change a sentence here in a way that matters to students, change LEGAL_UPDATED too: that is the only date to edit.
//
// A paragraph is a string, or a list of strings and links ({ href, text }) when a link sits inside the sentence.

export const LEGAL_UPDATED = { iso: '2026-11-23', text: '23 November 2026' };
export const TERMS_VERSION = LEGAL_UPDATED.iso;

const link = (href, text) => ({ href, text });

// What the retention table on the privacy page shows: [what students recognise, key in lib/retention.js]. The days come from the
// live policy, so the page is right even when the project changes a limit.
export const RETENTION_ROWS = [
    ['Support chats that only talked to the assistant', 'supportBotOnlyDays'],
    ['Closed support chats', 'supportClosedDays'],
    ['Support chats left open with no new message', 'supportStaleDays'],
    ['Any support message, at the very latest', 'supportHardCapDays'],
    ['Chat between a representative and the admin', 'representativeChatDays'],
    ['Representative links that were not approved', 'rejectedSubmissionDays'],
    ['Notifications you have read', 'readNotificationDays'],
    ['Any notification', 'anyNotificationDays'],
    ['Records of which resource links were opened', 'resourceClickDays'],
    ['Security log', 'securityEventDays']
];

export const PRIVACY = {
    description: 'What this student project stores about student accounts, representatives and the support chat, who can see it, how long it is kept and what you can do.',
    eyebrow: 'PLAIN-LANGUAGE NOTICE',
    heading: 'Your privacy matters.',
    intro: 'This notice explains what this student-run learning-resource website handles when you create an account, use the library, work as a representative or talk to the support chat.',
    sections: [
        {
            heading: 'About this website',
            paragraphs: [
                ['This is an independent project created by a UoVT student for the benefit of fellow students. It is not an official University of Vocational Technology (UoVT) website or service. The project maintainer runs it and can reach the data described here to keep the service working.']
            ]
        },
        {
            heading: 'What we ask when you create an account',
            paragraphs: [
                'To create an account, the website asks for a username, university index number, university or campus, faculty and department, your degree course, current semester, gender, date of birth, university email address and a personal recovery email address (which must be different from your university email). Please choose “Prefer not to say” if you do not want to state a gender.',
                'Your degree course is picked from the list the admin keeps for your department. If your degree is not on the list, you describe it: the award, whether it is an Honours or General degree, how many years and semesters it has, and its subject name. The degree course decides which learning resources you see.',
                'A telephone number and a name to show instead of your username are optional. Your acceptance of the Terms is kept with the date and the version you accepted.'
            ]
        },
        {
            heading: 'What the site records while you use it',
            paragraphs: [
                'The site keeps the time of your last sign-in, the one before it and how many times you have signed in. It keeps the resources you pin, the resource links you open (which link and when, tied to your account), the feedback and broken-link reports you send, and when you last read the announcements.',
                'The record of opened links is used to count how many different students a representative’s videos have helped. A representative sees only that number, never who they are.'
            ]
        },
        {
            heading: 'Who can see your information',
            paragraphs: [
                'Other students never see your profile. Admins can see your account details to run the service: they can activate or deactivate an account, change a username or university email address (never the password and never the recovery email), move a student to another department or semester, and remove an account. The developer looks after the system and can see technical and security records.',
                'A representative for your department or degree course sees only totals: how many students are in the department or course and how many have opened their links. Support staff can read your messages in the support chat.'
            ]
        },
        {
            heading: 'Representatives',
            paragraphs: [
                'If you ask to become a representative, the site stores your request with your department and degree course, the links you send for review (title, subject, semester, link, audience and your note), and your private chat with the admin. The admin can see which representative sent a link. An approved link becomes a normal learning resource for the students it was approved for.'
            ]
        },
        {
            heading: 'Support chat',
            paragraphs: [
                'Students and visitors can use the support chat. Your messages are stored in a separate chat database and are read by the support team. If you are not signed in, the chat asks for an email address so the team can reply; your browser keeps it for that tab only, so you do not have to type it again.'
            ]
        },
        {
            heading: 'Passwords, sign-in cookies and device checks',
            paragraphs: [
                'The password is stored as a salted password hash; the original password is not stored as plain text. Do not use a password that you use for another important account.',
                'After sign-in, the website sets an HttpOnly session cookie. It keeps you signed in for 24 hours, or for 30 days if you choose “Trust this device”. The session token is stored as a hash together with your browser type and a hashed form of your IP address, so that Settings can list your signed-in devices. Signing out ends the session and clears the cookie.',
                'The site also sets a random device cookie that lasts two years. Only a keyed hash of it, and of your IP address, is stored. They are used to slow down repeated failed sign-ins and to block abusive traffic; the IP address itself is not stored in readable form.'
            ]
        },
        {
            heading: 'Information kept in your browser',
            paragraphs: [
                'Your display choices (theme, text size and language), how you sorted the library and, for representatives, a draft that was not sent are kept on your device only. Signing out clears the temporary items this site keeps for your account in that browser, such as saved copies of pages and your support email.'
            ]
        },
        {
            heading: 'Emails and password recovery',
            paragraphs: [
                'If you verify your email address or ask for a password reset, the website sends a single-use link through the project’s email provider. A verification link goes to your university email address. A password reset link goes to your personal recovery email address when you have saved one, and to your university email address when you have not. You can add, change or remove the recovery email in your account settings after confirming your password. Reset links expire after 30 minutes. The website stores a hash of the link’s token, not the usable token itself; using a reset link changes your password and signs out your existing student sessions.'
            ]
        },
        {
            heading: 'Services that help run the site',
            paragraphs: [
                'Student accounts, sessions and resources are stored in a Supabase database, and the support chat in MongoDB Atlas. The hosting platform and these providers process the basic technical information needed to deliver and protect the website.',
                'Some pages, for example the student account and representative pages, load their fonts from Google Fonts, so your browser contacts Google when they open. When a representative pastes a YouTube link, the preview shows its thumbnail from YouTube.',
                'Resource links lead to other websites. When you open one, you leave this website and the destination’s privacy practices apply. Please do not send passwords, payment details, government identity numbers or other sensitive information through a resource link, feedback report or the support chat.'
            ]
        },
        {
            heading: 'How long information is kept',
            paragraphs: [
                'Your account details stay until you delete your account or an admin removes it; a deactivated account is kept, with nothing deleted, until you sign in again. Older records are removed automatically by the following limits, which the project can change.'
            ],
            retention: true
        },
        {
            heading: 'Your choices and questions',
            paragraphs: [
                ['In Settings you can change your details, sign out your other devices, deactivate your account for a break, or delete it. Deleting needs your password and removes your profile, sessions, pins, feedback, representative requests, messages and links. The record that a resource link was opened stays, without your username, so the counts remain right. Support chats are removed when their time above is over, not at the moment you delete the account.'],
                ['You can choose “Prefer not to say” for gender and leave the telephone field blank. The other profile fields are needed to register. If you have a question about this project’s data handling, use the ', link('/contact', 'project contact page'), '. A project contact email may not yet be available. Do not send your password.']
            ]
        },
        {
            heading: 'Changes to this notice',
            paragraphs: [
                'The date at the top shows when this notice last changed in a way that matters. Earlier wording is not kept on this page.'
            ]
        }
    ],
    note: {
        title: 'Student project notice',
        text: 'This plain-language notice describes the website’s current features. It is not legal advice, a promise of service availability, or an official university privacy notice.'
    }
};

export const TERMS = {
    description: 'The rules for using this independent UoVT student-created learning-resource website: accounts, degree courses, representatives, the support chat and links.',
    eyebrow: 'USING THIS WEBSITE',
    heading: 'Simple guidelines for the student hub.',
    intro: 'Please use this independent student resource project responsibly and check important information with official sources.',
    sections: [
        {
            heading: 'What this project is',
            paragraphs: [
                'This website was created by a UoVT student for the benefit of fellow students. It is an independent, student-maintained learning-resource hub—not an official website, service, or communication channel of the University of Vocational Technology (UoVT).'
            ]
        },
        {
            heading: 'Accounts and passwords',
            paragraphs: [
                'Keep your account credentials private and use a unique password. You are responsible for activity carried out through your account. Do not try to access another person’s account or interfere with the website.',
                ['When creating an account, provide accurate student profile information, accept these Terms and Conditions, and confirm that you have read the ', link('/privacy', 'Privacy Notice'), '. Your acceptance date and the Terms version are recorded with your account.'],
                'You can deactivate or delete your own account in Settings at any time.'
            ]
        },
        {
            heading: 'Degree courses, semesters and who sees what',
            paragraphs: [
                'The library shows learning resources by your department, degree course and semester. Admins decide who can see each resource, for example one degree course, selected degree courses, a department, or all registered student accounts. If you chose the wrong degree course or department, material may be missing, so keep them correct in Settings.',
                'Making a resource visible to everyone does not make anyone’s profile public, and the learning portal still requires an account.'
            ]
        },
        {
            heading: 'Educational resources and ownership',
            paragraphs: [
                'The hub organises links to learning materials for convenience. Linked material may be hosted by third parties. Its authors and rights holders retain their rights; a link on this website does not transfer ownership or mean this project has permission to redistribute the material.',
                'Use resources for lawful study, respect the terms of the website hosting each resource, and do not upload, share or redistribute material unless you have the right to do so.'
            ]
        },
        {
            heading: 'Representatives',
            paragraphs: [
                'A representative is a student the admin has approved to send learning links for their department or degree course. The role can be ended by the admin at any time and does not speak for any university. A representative gets no access to other students’ details beyond totals.',
                'Every link a representative sends is checked by the admin before students see it. Send only material you have the right to share. The admin may change who can see a link, reject it, or remove it later.'
            ]
        },
        {
            heading: 'Support chat',
            paragraphs: [
                'The support chat helps with using this website. It is not for emergencies or for academic, disciplinary or legal matters. Be respectful, and never share your password. Messages are read by the support team and are removed after the time given in the Privacy Notice. The chat can be paused for maintenance.'
            ]
        },
        {
            heading: 'External links and accuracy',
            paragraphs: [
                'External websites are managed by others and may change or become unavailable. The student maintainer cannot guarantee that every link is current, complete, safe or endorsed by any university. Check important academic details and deadlines through official university sources.'
            ]
        },
        {
            heading: 'Respectful and lawful use',
            paragraphs: [
                ['Do not use the website to harass others, distribute unlawful material, attempt unauthorised access, probe or attack the service, disrupt it, or misuse shared resources. Report broken or inappropriate links through the ', link('/contact', 'project contact page'), '.'],
                'The site protects itself automatically: a browser that makes repeated failed sign-ins or suspicious requests can be blocked. An admin may deactivate or remove an account that breaks these guidelines or puts the service or other students at risk.'
            ]
        },
        {
            heading: 'Availability and changes',
            paragraphs: [
                'This is a student-maintained project provided for general educational convenience. Features, resource links or availability may change as the project develops, and the site may be paused for maintenance. The website does not replace official university guidance, course materials or advice from lecturers.',
                'The date at the top shows when these guidelines last changed in a way that matters. The version you accepted when you signed up stays on your account.'
            ]
        }
    ],
    note: {
        title: 'Student project notice',
        text: 'These guidelines describe intended use of this independent project. They are not an official university policy, university endorsement, or legal advice.'
    }
};

const partsOf = paragraph => [].concat(paragraph).map(part => (typeof part === 'string' ? part : part.text));

/** Every sentence the two pages show, for the translator's phrase list (text pieces around a link are separate phrases). */
export function legalPhrases() {
    const out = [`Last updated: ${LEGAL_UPDATED.text}`, 'What', 'Kept for (days)', ...RETENTION_ROWS.map(([label]) => label)];
    for (const doc of [PRIVACY, TERMS]) {
        out.push(doc.eyebrow, doc.heading, doc.intro, doc.note.title, doc.note.text);
        for (const section of doc.sections) {
            out.push(section.heading);
            for (const paragraph of section.paragraphs) out.push(...partsOf(paragraph));
        }
    }
    return out.map(text => text.trim()).filter(Boolean);
}
