// MongoDB connection for the support chat. One client is reused by every request on a server instance.
// MONGODB_CONNECTION_STRING  -> the mongodb+srv://... string from Atlas (MONGODB_URI also works)
// MONGODB_DB_NAME            -> optional, default "uovt_support"
// MONGODB_POOL_MAX           -> optional, connections per server instance (default 3)
import { MongoClient } from 'mongodb';

let clientPromise = null;

export function isMongoConfigured(env = process.env) {
    return Boolean(env.MONGODB_CONNECTION_STRING || env.MONGODB_URI);
}

export async function getMongoDb(env = process.env) {
    const uri = env.MONGODB_CONNECTION_STRING || env.MONGODB_URI;
    if (!uri) {
        const error = new Error('MONGODB_CONNECTION_STRING is not set, so the support chat database is not connected.');
        error.code = 'MONGODB_NOT_CONFIGURED';
        throw error;
    }
    if (!clientPromise) {
        const client = new MongoClient(uri, {
            maxPoolSize: Math.min(20, Math.max(1, Number(env.MONGODB_POOL_MAX) || 3)),
            minPoolSize: 0,
            maxIdleTimeMS: 30000,
            serverSelectionTimeoutMS: 8000,
            connectTimeoutMS: 8000,
            appName: 'uovt-handle'
        });
        clientPromise = client.connect().then(() => client).catch(error => { clientPromise = null; throw error; });
    }
    const client = await clientPromise;
    return client.db(env.MONGODB_DB_NAME || 'uovt_support');
}

export async function closeMongo() {
    if (!clientPromise) return;
    const client = await clientPromise.catch(() => null);
    clientPromise = null;
    await client?.close();
}
