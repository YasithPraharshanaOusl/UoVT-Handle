// The bot answers every new support chat database starts with, whichever backend keeps the chat (MongoDB or the main MySQL / PostgreSQL database).
// English and Singlish keywords (the bot also forgives spelling slips, word forms, filler words and word order, see lib/support-chat-rules.js).
// Staff can edit all of them in Support > Bot & replies, and can add Sinhala-letter keywords there.
//
// Each row: [title, keywords (comma separated), answer, link]. Keep an answer under 800 characters.
export const SEED_KB = [
    ['Forgot password',
        'forgot password,reset password,password reset,lost password,recover password,password recovery,wrong password,password eka,mathaka naha,password eka mathaka naha,password eka reset',
        'Use "Forgot your password?" on the log-in page. We e-mail a reset link to your recovery e-mail if you saved one, otherwise to your university e-mail. The link works for 30 minutes and can be used once. Check your spam folder if it does not arrive.',
        '/account/forgot-password'],
    ['I cannot sign in',
        'cant login,login problem,login issue,login error,login not working,unable to login,not able to login,login wenna ba,login wenne naha,login eka wada naha,sign in problem,wrong username,forgot username,username mathaka naha',
        'Check these in order: (1) your username and password must be exact (capital letters count); (2) forgot the password? use "Forgot your password?"; (3) a new account must first verify its university e-mail (check spam); (4) after several wrong passwords the account is locked, so press "Talk to the support team" with your username; (5) an "access blocked" page means this device was blocked: use the appeal option on it.',
        '/account/login'],
    ['Account locked',
        'account locked,locked account,lock una,account lock,too many attempts,too many wrong passwords,unlock account,unlock my account,account eka lock',
        'After several wrong passwords an account is locked to protect it. Press "Talk to the support team" and tell us your username. An admin will check and unlock it.',
        null],
    ['Verification e-mail not arriving',
        'verification email,verify email,verify my email,email not coming,email not received,mail not received,mail eka enne naha,verification link,resend verification,confirmation email,activation email,did not get email',
        'Check your spam folder first. On the log-in page you can ask for a new verification link. If e-mail is switched off for this site, an admin can approve your account instead.',
        '/account/login'],
    ['Account waiting for approval',
        'waiting approval,pending approval,account pending,not approved,approve my account,account approval,admin approval,admin approve,approve karanna,approval eka',
        'Some accounts wait for an admin to approve them, and details you typed yourself (a campus, faculty or department that was not listed) are checked too. You can use the library once it is approved. If it has been several days, press "Talk to the support team" with your username and university e-mail.',
        null],
    ['Create an account',
        'sign up,signup,create account,new account,how to register,register account,account hadanna,register wenna,registration',
        'Press "Sign up" on the log-in page. You need a username, your university index number, your university e-mail, your campus, faculty, department and current semester. If your campus, faculty or department is missing, you can request it on the form and an admin will review it.',
        '/account/signup'],
    ['Change my password',
        'change password,update password,new password,password change,change my password,password maru,password eka maru karanna,password eka wenas',
        'Signed in? Open Settings in your account and use the password section: you confirm your current password and choose a new one (8 to 128 characters). Cannot remember the current one? Use "Forgot your password?" on the log-in page.',
        '/account/settings'],
    ['Change department, campus or degree course',
        'change department,change campus,change faculty,change degree,change course,wrong department,wrong faculty,wrong campus,wrong degree,department eka wenas,faculty eka wenas,campus eka wenas,degree course,degree program,course eka wenas,department not listed,faculty not listed,campus not listed',
        'Open Settings in your account and update your campus, faculty and department. If your department has more than one degree course you also choose yours there, and that decides which materials you see. If yours is not listed you can request a new one.',
        '/account/settings'],
    ['Find notes and resources',
        'find notes,where are notes,notes kothanada,find resources,past papers,lecture videos,study material,learning library,library,semester notes,no resources,nothing in library,library eka empty',
        'Open your Learning Library from the account menu and choose your semester tab ("Common" and "Pre-academic" come first). The Public tab lists links shared with everyone. If you see too little, check that your campus, faculty, department (and degree course, if your department has several) are right in Settings.',
        '/account/dashboard'],
    ['Missing subject or broken link',
        'missing subject,subject missing,broken link,link not working,dead link,resource missing,video not playing,video not working,link eka wada naha,subject eka naha,notes missing,video eka play wenne naha',
        'Tell us the subject, semester, your degree course (if your department has several) and which link is broken. Press "Talk to the support team" and we will fix it or pass it to the admin.',
        null],
    ['Pin or favourite a resource',
        'pin,favourite,favorite,save resource,bookmark,pin board',
        'Use the pin button on a resource card to add it to your Pin Board on the dashboard. You can keep a few pins at a time.',
        '/account/dashboard'],
    ['Change language, theme or text size',
        'language,theme,dark mode,eye care,text size,font size,sinhala,bhashawa,night mode',
        'Open the settings button (gear) at the bottom right. There you can choose the language, an eye-care theme and the text size.',
        null],
    ['Update my details',
        'update profile,edit profile,change email,recovery email,change name,change phone,wrong index number,change username,wrong username,my details wrong',
        'Open Settings in your account to change your name, study details and recovery e-mail. If a detail is wrong and you cannot edit it (for example your username or index number), press "Talk to the support team" and tell us the correct value.',
        '/account/settings'],
    ['Blocked access',
        'device blocked,access blocked,blocked device,i am blocked,blocked from site,block eka,appeal block,blocked account',
        'An "access blocked" page means the site\'s protection blocked this device, for example after many wrong passwords. Use the appeal option on that page. If you cannot, press "Talk to the support team" and describe what happened.',
        '/account/appeal'],
    ['Use ULLMS on my phone',
        'install app,install on phone,install on my phone,add to home screen,mobile app,phone app,ullms app,app eka,download app,use on phone',
        'ULLMS runs in your phone browser and can sit on your home screen: in Chrome open the menu and choose "Install app" or "Add to Home screen"; in Safari use Share, then "Add to Home Screen".',
        null],
    ['Delete or deactivate my account',
        'delete account,deactivate,remove account,close account,account eka delete',
        'You can deactivate or delete your own account from Settings in your account. Deleting removes your profile and cannot be undone.',
        '/account/settings'],
    ['Report a problem or idea',
        'report bug,report problem,feedback,suggestion,complaint,site not working,page not loading,page error,website slow,error message',
        'Tell us what you did and what you saw: the page name and any error text help a lot. Press "Talk to the support team" and a person will look into it.',
        null],
    ['When will the team reply',
        'when will you reply,how long,response time,how fast,reply eka,support hours,office hours,still waiting',
        'A person replies here as soon as someone is free. You can close this panel: a badge appears on the chat button when the team answers.',
        null],
    ['Contact an admin',
        'admin,contact admin,talk to admin,human,person,agent,real person',
        'Press "Talk to the support team". A person will read your message and, if needed, pass it to an admin.',
        null]
];

// What the first version of the bot shipped with. A database that still holds one of these rows UNCHANGED (same keywords and same answer) is
// brought up to the wording above; a row a person has edited is never touched, and a row they deleted does not come back.
const LEGACY = {
    'Forgot password': ['forgot password,reset password,password reset,lost password,mama password,password eka,mathaka naha', 'Use "Forgot your password?" on the log-in page. We will e-mail a reset link to the university e-mail you registered with. The link works for 30 minutes.'],
    'Verification e-mail not arriving': ['verification,verify email,verify e-mail,email not coming,mail not received,mail eka enne naha', 'Check your spam folder first. On the log-in page you can ask for a new verification link. If e-mail is switched off for this site, an admin can approve your account instead.'],
    'Account locked': ['locked,account locked,too many attempts,can not login,cannot login,login wenna ba,lock una', 'After several wrong passwords an account is locked to protect it. Press "Talk to the support team" and tell us your username. An admin will check and unlock it.'],
    'Change department, campus or degree course': ['change department,change campus,wrong department,wrong faculty,faculty eka,department eka wenas,degree course,degree program,wrong degree,course eka wenas', 'Open Settings in your account and update your campus, faculty and department. If your department has more than one degree course you also choose yours there, and that decides which materials you see. If yours is not listed you can request a new one.'],
    'Missing subject or broken link': ['missing subject,broken link,link not working,link eka wada naha,subject eka naha,resource missing,video not playing', 'Tell us the subject, semester, your degree course (if your department has several) and which link is broken. Press "Talk to the support team" and we will fix it or pass it to the admin.'],
    'Pin or favourite a resource': ['pin,favourite,favorite,save resource,bookmark,pin board', 'Use the pin button on a resource card to add it to your Pin Board on the dashboard. You can keep a few pins at a time.'],
    'Change language, theme or text size': ['language,theme,dark mode,eye care,text size,font size,sinhala,bhashawa', 'Open the settings button (gear) at the bottom right. There you can choose the language, an eye-care theme and the text size.'],
    'Delete or deactivate my account': ['delete account,deactivate,remove account,close account,account eka delete', 'You can deactivate or delete your own account from Settings in your account. Deleting removes your profile and cannot be undone.'],
    'Contact an admin': ['admin,contact admin,talk to admin,human,person,agent,real person', 'Press "Talk to the support team". A person will read your message and, if needed, pass it to an admin.']
};

/**
 * What to do to a database that was seeded by an older version. `existing` = its rows ({ title, keywords, answer }).
 * Returns { insert: [[title, keywords, answer, link]...], update: [{ title, keywords, answer, link }...] }. Pure, so both backends share it.
 */
export function planSeedUpgrade(existing) {
    const byTitle = new Map((existing || []).map(row => [String(row.title), row]));
    const insert = [], update = [];
    for (const [title, keywords, answer, link] of SEED_KB) {
        const row = byTitle.get(title);
        const old = LEGACY[title];
        if (!row) { if (!old) insert.push([title, keywords, answer, link]); continue; } // an old answer a person deleted stays deleted
        if (row.keywords === keywords && row.answer === answer) continue; // already current
        if (old && row.keywords === old[0] && row.answer === old[1]) update.push({ title, keywords, answer, link });
    }
    return { insert, update };
}
