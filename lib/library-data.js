// The learning-library data of one department and degree course (subjects and their links, by category and semester), kept in
// memory for 30 seconds. Moved out of the `content` class of pages/account.jsx so the API (api/student.js) and the dashboard share
// one copy. The degree course is empty for a department that asks for none, so those departments keep one key each.
import { libraryKey } from './resource-scope.js';

const DATABASE_CACHE = new Map();

export async function getLibraryDatabase(store, departmentId, degreeCourseId = null) {
    const key = libraryKey(departmentId, degreeCourseId);
    const cached = DATABASE_CACHE.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    const value = await store.getPortalDatabase(departmentId, degreeCourseId);
    DATABASE_CACHE.set(key, { value, expiresAt: Date.now() + 30_000 });
    return value;
}

// For tests: forget what was kept.
export function clearLibraryCache() {
    DATABASE_CACHE.clear();
}
