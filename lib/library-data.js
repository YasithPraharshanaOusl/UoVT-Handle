// The learning-library data of one department (subjects and their links, by category and semester), kept in memory for 30 seconds.
// Moved unchanged out of the `content` class of pages/account.jsx so the API (api/student.js) and the dashboard share one copy.
const DATABASE_CACHE = new Map();

export async function getLibraryDatabase(store, departmentId) {
    const key = String(departmentId || 'all');
    const cached = DATABASE_CACHE.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    const value = await store.getPortalDatabase(departmentId);
    DATABASE_CACHE.set(key, { value, expiresAt: Date.now() + 30_000 });
    return value;
}

// For tests: forget what was kept.
export function clearLibraryCache() {
    DATABASE_CACHE.clear();
}
