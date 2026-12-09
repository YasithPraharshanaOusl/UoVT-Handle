// The database settings now live in the separate database module (database/config/settings.js). This file only re-exports them,
// so every import in the app and in the tests keeps working.
export * from '../database/config/settings.js';
