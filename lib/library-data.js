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

// How many subjects one library section holds in each period (library code 0-9), only the periods that hold something:
// { '1': 4, '6': 2 }. The student menu uses it to put the sections that are empty in the chosen period last (S-11).
export function periodCounts(database, slug) {
    const counts = {};
    const byPeriod = database && typeof database === 'object' ? database[slug] : null;
    if (!byPeriod || typeof byPeriod !== 'object') return counts;
    for (const [period, subjects] of Object.entries(byPeriod)) {
        if (/^(?:\d|1\d|2[0-5])$/.test(period) && Array.isArray(subjects) && subjects.length) counts[period] = subjects.length;
    }
    return counts;
}
