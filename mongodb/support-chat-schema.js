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
import { SEED_KB, planSeedUpgrade } from '../lib/support-chat-seed.js';

export { SEED_KB };

export const SCHEMA_VERSION = 5;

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
    }],
    ['handoffs', { conversation_id: 1 }, {
        name: 'one_open_support_handoff_per_conversation',
        unique: true,
        partialFilterExpression: {
            kind: 'support_to_admin',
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

// Creates the indexes and the starting bot answers. Safe to run any number of times.
export async function ensureSupportChatSchema(db, { force = false } = {}) {
    const meta = db.collection(COLLECTIONS.meta);
    if (!force) {
        const done = await meta.findOne({ _id: 'schema' });
        if (done && done.version >= SCHEMA_VERSION) return false;
    }
    // Before adding the partial unique support-to-admin index, consolidate historical duplicates.
    // Keep the oldest request; close later duplicates with an audit-friendly explanation.
    const duplicateSupportHandoffs = await db.collection(COLLECTIONS.handoffs).aggregate([
        { $match: { kind: 'support_to_admin', status: 'open', conversation_id: { $type: 'number' } } },
        { $sort: { _id: 1 } },
        { $group: { _id: '$conversation_id', ids: { $push: '$_id' } } },
        { $match: { 'ids.1': { $exists: true } } }
    ]).toArray();
    for (const group of duplicateSupportHandoffs) {
        const now = new Date();
        await db.collection(COLLECTIONS.handoffs).updateMany(
            { _id: { $in: group.ids.slice(1) } },
            { $set: {
                status: 'closed',
                resolution: 'Duplicate open escalation consolidated during support schema upgrade.',
                resolved_by: 'system',
                resolved_at: now,
                updated_at: now
            } }
        );
    }
    await Promise.all(INDEXES.map(([key, keys, options]) => db.collection(COLLECTIONS[key]).createIndex(keys, options)));
    await Promise.all(ttlIndexes().map(index => createTtlIndex(db, index)));

    const kb = db.collection(COLLECTIONS.kb);
    const seeded = await meta.findOne({ _id: 'seed' });
    if (!seeded && await kb.estimatedDocumentCount() === 0) {
        const now = new Date();
        await kb.insertMany(SEED_KB.map(([title, keywords, answer, link], index) => ({
            _id: index + 1, title, keywords, answer, link_url: link, enabled: true,
            hits: 0, helpful: 0, unhelpful: 0, updated_at: now
        })));
        await db.collection(COLLECTIONS.counters).updateOne(
            { _id: 'kb' }, { $max: { seq: SEED_KB.length } }, { upsert: true });
        await meta.updateOne({ _id: 'seed' }, { $set: { version: 2, updated_at: now } }, { upsert: true });
    } else if (!seeded) {
        // A database seeded by an older version: add the new answers once and bring UNCHANGED old ones up to date (planSeedUpgrade).
        // A row a person edited is left alone and one they deleted does not come back.
        const claim = await meta.updateOne({ _id: 'seed' }, { $setOnInsert: { version: 2, updated_at: new Date() } }, { upsert: true });
        if (claim.upsertedCount === 1) {
            const plan = planSeedUpgrade(await kb.find({}, { projection: { title: 1, keywords: 1, answer: 1 } }).toArray());
            const counters = db.collection(COLLECTIONS.counters);
            for (const [title, keywords, answer, link] of plan.insert) {
                const next = await counters.findOneAndUpdate({ _id: 'kb' }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
                const id = (next?.value ?? next).seq;
                await kb.insertOne({ _id: id, title, keywords, answer, link_url: link, enabled: true, hits: 0, helpful: 0, unhelpful: 0, updated_at: new Date() });
            }
            for (const item of plan.update) {
                await kb.updateOne({ title: item.title }, { $set: { keywords: item.keywords, answer: item.answer, link_url: item.link, updated_at: new Date() } });
            }
        }
    }
    await meta.updateOne({ _id: 'schema' }, { $set: { version: SCHEMA_VERSION, updated_at: new Date() } }, { upsert: true });
    return true;
}

// `npm run setup:support-db`  ->  prepares the database now instead of waiting for the first chat.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { loadEnvFiles } = await import('../lib/load-env.js');
    loadEnvFiles(new URL('..', import.meta.url).pathname);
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
