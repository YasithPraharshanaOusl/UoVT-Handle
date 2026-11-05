// API entry point. server.js calls registerApi(app) once; everything under api/ returns JSON (or a file download), never a page.
//
//   api/public.js     /api/departments, /api/organization-options, /api/translations, student actions (rating, pins, clicks)
//   api/support.js    /api/support/*  (student + guest chat, support bot)
//   api/admin.js      /team/admin/api/*
//   api/developer.js  /team/develop/api/*  (stats, health, exports, backup, SQL console)
//   api/cron.js       /api/cron/*  (Vercel Cron)
//
// Shared middleware (security headers, device gate, rate limit, maintenance mode, body parsing) still runs first in server.js.
import { registerPublicApi } from './public.js';
import { registerSupportApi } from './support.js';
import { registerAdminApi } from './admin.js';
import { registerDeveloperApi } from './developer.js';
import { registerCronApi } from './cron.js';

export function registerApi(app) {
    registerPublicApi(app);
    registerSupportApi(app);
    registerAdminApi(app);
    registerDeveloperApi(app);
    registerCronApi(app);
}
