// Where the support CHAT is stored. Two places are possible, and the choice is a setting, not code:
//   mongodb   MongoDB (Atlas or a local mongod): lib/support-chat-mongo.js
//   database  the same MySQL / MariaDB or PostgreSQL database as the rest of the app (or another named connection): lib/support-chat-database.js
// SUPPORT_CHAT_DB=mongodb | database      empty = MongoDB when its connection string is set, otherwise the database (so a MySQL-only install works).
// SUPPORT_CHAT_CONNECTION=<name>          which named database connection holds the chat tables when the chat is in a database (default: main).
// Pure functions: they read the settings they are given and touch nothing else.

const MONGO_WORDS = new Set(['mongodb', 'mongo']);
const DATABASE_WORDS = new Set(['database', 'db', 'sql', 'main', 'mysql', 'mariadb', 'postgres', 'postgresql']);

export const mongoUrlSet = (env = process.env) => Boolean(env.MONGODB_CONNECTION_STRING || env.MONGODB_URI);

/** What SUPPORT_CHAT_DB says: 'mongodb', 'database', '' (not set) or 'unknown' (a value nobody understands). */
export function supportChatChoice(env = process.env) {
    const value = String(env.SUPPORT_CHAT_DB ?? '').trim().toLowerCase();
    if (!value || value === 'auto') return '';
    if (MONGO_WORDS.has(value)) return 'mongodb';
    if (DATABASE_WORDS.has(value)) return 'database';
    return 'unknown';
}

/** The backend in use: 'mongodb' or 'database'. A wrong value falls back to the automatic choice (checkConfig tells the person). */
export function supportChatBackend(env = process.env) {
    const choice = supportChatChoice(env);
    if (choice === 'mongodb' || choice === 'database') return choice;
    return mongoUrlSet(env) ? 'mongodb' : 'database';
}

/** The named database connection that holds the chat tables when the chat is in a database. */
export function supportChatConnection(env = process.env) {
    const name = String(env.SUPPORT_CHAT_CONNECTION ?? '').trim().toLowerCase();
    return /^[a-z][a-z0-9_-]{0,30}$/.test(name) ? name : 'main';
}
