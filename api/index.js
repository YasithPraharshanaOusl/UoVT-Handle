// API entry point. server.js calls registerApi(app, { renderPage }) once; everything under /api (and /team/admin/api, /team/develop/api)
// answers JSON (or a file download), never a page. The one exception is the index page at /api.
//
//   api/registry.js   the list of every route (feeds the index page, the 404 / 405 answers and the tests)
//   api/guards.js     JSON 404 / 405 for unknown addresses, JSON errors for broken bodies
//   api/public.js     /api/departments, /api/organization-options, /api/translations, student actions (rating, pins, clicks)
//   api/student.js    /api/student/*  (what a signed-in student's pages read: the library)
//   api/support.js    /api/support/*  (student + guest chat, support bot)
//   api/admin.js      /team/admin/api/*
//   api/developer.js  /team/develop/api/*  (stats, health, exports, backup, SQL console)
//   api/cron.js       /api/cron/*  (Vercel Cron)
//   pages/api/index.jsx   what a person sees at /api
//
// Rule: a browser script reaches the database only through these routes (tests/api-contract.test.js checks every address a script calls).
// Shared middleware (security headers, device gate, rate limit, maintenance mode, body parsing) still runs first in server.js.
import { registerSeasonalMusicApi } from './seasonal-music.js';
import { registerPublicApi } from './public.js';
import { registerStudentApi } from './student.js';
import { registerSupportApi } from './support.js';
import { registerAdminApi } from './admin.js';
import { registerDeveloperApi } from './developer.js';
import { registerCronApi } from './cron.js';
import { registerBirthdayApi } from './birthday.js';
import { registerRepresentativeApi } from './representative.js';
import { registerManagementApi } from './management.js';
import { API_ROUTES } from './registry.js';
import { apiNotFound, apiErrors } from './guards.js';

export function registerApi(app, { renderPage } = {}) {
    registerPublicApi(app);
    registerSeasonalMusicApi(app);
    registerStudentApi(app);
    registerSupportApi(app);
    registerAdminApi(app);
    registerDeveloperApi(app);
    registerCronApi(app);
    registerBirthdayApi(app);
    registerRepresentativeApi(app);
    registerManagementApi(app);

    // /api  ->  a readable page for people, the same list as JSON for programs.
    app.get(['/api', '/api/'], async (req, res, next) => {
        res.setHeader('Cache-Control', 'no-store');
        const wantsJson = req.query.format === 'json' || !renderPage || req.accepts(['html', 'json']) === 'json';
        if (wantsJson) return res.json({ name: 'ULLMS API', routes: API_ROUTES.map(({ group, method, path, access, summary, body, answers }) => ({ group, method, path, access, summary, body: body || null, answers })) });
        return renderPage('api/index', req, res, next);
    });

    // Must stay last: anything under an API address that no route above answered, and every error thrown on the way.
    app.use(apiNotFound);
    app.use(apiErrors);
}
