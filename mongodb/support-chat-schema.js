// MongoDB layout of the SUPPORT CHAT.  (Supabase keeps students, resources, sessions and support-team accounts.)
//
// Database name:  MONGODB_DB_NAME  (default "ullms_support")
// Connection:     MONGODB_CONNECTION_STRING  (see lib/mongo.js)
//
// Collections (every document uses a plain number as _id, so chat URLs such as /team/support/c/12 stay the same):
//
//   support_conversations  one chat
//       _id, student_username | null, guest_key | null, contact_email | null, category, subject,
//       status ('bot' | 'waiting_staff' | 'open' | 'waiting_student' | 'escalated' | 'closed'), priority,
//       assigned_staff | null, unmatched_count, last_message_at, first_response_at | null, closed_at | null, created_at
//   support_messages       one message of a chat
//       _id, conversation_id, sender_type ('student' | 'guest' | 'bot' | 'staff' | 'system'), sender_name | null,
//       body, is_internal, kb_id | null, helpful (1 | -1 | null), created_at
//   support_kb             bot knowledge base:   _id, title, keywords, answer, link_url | null, enabled, hits, helpful, unhelpful, updated_at
//   support_canned         staff canned replies: _id, title, body
//   support_misses         questions the bot could not answer: _id (the text), times, last_seen
//   support_handoffs       student/support escalations: _id, kind, status ('open' | 'answered' | 'closed'), title, body,
//                          conversation_id | null, student_username/contact_email/category, created_by, resolution, created_at
//   support_spam           spam-guard state per person (lib/spam-guard.js): {_id, last_at, strikes, muted_until, expires_at}; removed by a TTL index after 24 h
//   support_counters       {_id: <collection name>, seq}  gives the next number for _id
//   support_meta           {_id: 'schema', version}       so a cold start costs one read once the schema is ready
//
// The app calls ensureSupportChatSchema() by itself the first time the chat is used.
// To prepare the database by hand, run once:   npm run setup:support-db

import { pathToFileURL } from 'node:url';
import { getRetentionPolicy } from '../lib/retention.js';

export const SCHEMA_VERSION = 3;

export const COLLECTIONS = {
    conversations: 'support_conversations',
    messages: 'support_messages',
    kb: 'support_kb',
    canned: 'support_canned',
    misses: 'support_misses',
    handoffs: 'support_handoffs',
    counters: 'support_counters',
    spam: 'support_spam',
    meta: 'support_meta'
};

// [collection key, index keys, options]
export const INDEXES = [
    ['conversations', { status: 1, priority: -1, last_message_at: 1 }, { name: 'queue' }],
    ['conversations', { student_username: 1 }, { name: 'student' }],
    ['conversations', { guest_key: 1 }, { name: 'guest' }],
    ['conversations', { created_at: 1 }, { name: 'created' }],
    ['messages', { conversation_id: 1, _id: 1 }, { name: 'thread' }],
    ['misses', { last_seen: -1 }, { name: 'recent' }],
    ['handoffs', { status: 1, created_at: -1 }, { name: 'status' }],
    ['handoffs', { conversation_id: 1 }, { name: 'conversation' }],
    ['handoffs', { conversation_id: 1 }, {
        name: 'one_open_student_escalation_per_conversation',
        unique: true,
        partialFilterExpression: {
            kind: 'student_to_support',
            status: 'open',
            conversation_id: { $type: 'number' }
        }
    }]
];

// Indexes that make MongoDB delete old documents by itself (free tier = 512 MB, so nothing may pile up).
// Lengths come from lib/retention.js. If an admin changes a limit, collMod below updates the existing index.
export function ttlIndexes(policy = getRetentionPolicy()) {
    const days = value => value * 86400;
    return [
        ['messages', { created_at: 1 }, { name: 'ttl_messages', expireAfterSeconds: days(policy.supportHardCapDays) }],
        ['misses', { last_seen: 1 }, { name: 'ttl_misses', expireAfterSeconds: days(policy.supportMissDays) }],
        ['spam', { expires_at: 1 }, { name: 'ttl_spam', expireAfterSeconds: 0 }]
    ];
}

async function createTtlIndex(db, [key, keys, options]) {
    const collection = db.collection(COLLECTIONS[key]);
    try {
        await collection.createIndex(keys, options);
    } catch (error) {
        // 85 / 86: an index with this name already exists with a different lifetime -> change the lifetime in place.
        if (error.code !== 85 && error.code !== 86) throw error;
        await db.command({ collMod: COLLECTIONS[key], index: { name: options.name, expireAfterSeconds: options.expireAfterSeconds } });
    }
}

// Answers every new database starts with (English and Singlish keywords). Staff can edit all of them.
export const SEED_KB = [
    ['Forgot password', 'forgot password,reset password,password reset,lost password,mama password,password eka,mathaka naha', 'Use "Forgot your password?" on the log-in page. We will e-mail a reset link to the university e-mail you registered with. The link works for 30 minutes.', '/account/forgot-password'],
    ['Verification e-mail not arriving', 'verification,verify email,verify e-mail,email not coming,mail not received,mail eka enne naha', 'Check your spam folder first. On the log-in page you can ask for a new verification link. If e-mail is switched off for this site, an admin can approve your account instead.', '/account/login'],
    ['Account locked', 'locked,account locked,too many attempts,can not login,cannot login,login wenna ba,lock una', 'After several wrong passwords an account is locked to protect it. Press "Talk to the support team" and tell us your username. An admin will check and unlock it.', null],
    ['Change department, campus or degree course', 'change department,change campus,wrong department,wrong faculty,faculty eka,department eka wenas,degree course,degree program,wrong degree,course eka wenas', 'Open Settings in your account and update your campus, faculty and department. If your department has more than one degree course you also choose yours there, and that decides which materials you see. If yours is not listed you can request a new one.', '/account/settings'],
    ['Missing subject or broken link', 'missing subject,broken link,link not working,link eka wada naha,subject eka naha,resource missing,video not playing', 'Tell us the subject, semester, your degree course (if your department has several) and which link is broken. Press "Talk to the support team" and we will fix it or pass it to the admin.', null],
    ['Pin or favourite a resource', 'pin,favourite,favorite,save resource,bookmark,pin board', 'Use the pin button on a resource card to add it to your Pin Board on the dashboard. You can keep a few pins at a time.', '/account/dashboard'],
    ['Change language, theme or text size', 'language,theme,dark mode,eye care,text size,font size,sinhala,bhashawa', 'Open the settings button (gear) at the bottom right. There you can choose the language, an eye-care theme and the text size.', null],
    ['Delete or deactivate my account', 'delete account,deactivate,remove account,close account,account eka delete', 'You can deactivate or delete your own account from Settings in your account. Deleting removes your profile and cannot be undone.', '/account/settings'],
    ['Contact an admin', 'admin,contact admin,talk to admin,human,person,agent,real person', 'Press "Talk to the support team". A person will read your message and, if needed, pass it to an admin.', null]
];

// Creates the indexes and the starting bot answers. Safe to run any number of times.
export async function ensureSupportChatSchema(db, { force = false } = {}) {
    const meta = db.collection(COLLECTIONS.meta);
    if (!force) {
        const done = await meta.findOne({ _id: 'schema' });
        if (done && done.version >= SCHEMA_VERSION) return false;
    }
    await Promise.all(INDEXES.map(([key, keys, options]) => db.collection(COLLECTIONS[key]).createIndex(keys, options)));
    await Promise.all(ttlIndexes().map(index => createTtlIndex(db, index)));

    const kb = db.collection(COLLECTIONS.kb);
    if (await kb.estimatedDocumentCount() === 0) {
        const now = new Date();
        await kb.insertMany(SEED_KB.map(([title, keywords, answer, link], index) => ({
            _id: index + 1, title, keywords, answer, link_url: link, enabled: true,
            hits: 0, helpful: 0, unhelpful: 0, updated_at: now
        })));
        await db.collection(COLLECTIONS.counters).updateOne(
            { _id: 'kb' }, { $max: { seq: SEED_KB.length } }, { upsert: true });
    }
    await meta.updateOne({ _id: 'schema' }, { $set: { version: SCHEMA_VERSION, updated_at: new Date() } }, { upsert: true });
    return true;
}

// `npm run setup:support-db`  ->  prepares the database now instead of waiting for the first chat.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { default: dotenv } = await import('dotenv');
    dotenv.config({ path: '.env.local' });
    dotenv.config();
    const { getMongoDb, closeMongo } = await import('../lib/mongo.js');
    try {
        const db = await getMongoDb();
        const changed = await ensureSupportChatSchema(db, { force: true });
        console.log(`Support chat database "${db.databaseName}" is ready${changed ? '' : ' (nothing to change)'}.`);
    } catch (error) {
        console.error('Could not prepare the support chat database:', error.message);
        process.exitCode = 1;
    } finally {
        await closeMongo();
    }
}
