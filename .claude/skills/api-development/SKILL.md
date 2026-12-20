---
name: api-development
description: Design, implement, secure, document, and test JSON APIs in ULLMS. Use whenever adding or changing an /api, /team/*/api, request/response contract, API validation, API auth, API registry entry, or browser-to-server data flow.
---

# ULLMS API Development Skill

Use this skill whenever creating, changing, reviewing, or debugging a ULLMS API. This skill covers route design, validation, permissions, data access, errors, caching, documentation, and tests. When an API change requires relational tables, columns, indexes, SQL, schema migrations, transactions, data imports, or database performance work, also load `.claude/skills/database-development/SKILL.md` and follow it for the database portion.

## 1. Understand the architecture before editing

Read:

- `ARCHITECTURE.md`.
- `api/index.js` — module registration and final API error handlers.
- `api/registry.js` — canonical list of every API address and method.
- `api/guards.js` — JSON 404, 405, OPTIONS, and API error handling.
- `api/helpers.js` and `lib/api-validate.js` — shared helpers and strict request parsing.
- The relevant `api/*.js` module.
- The corresponding `lib/*-store.js` data methods and `lib/portal-store.js` composition.
- `server.js` — body parsers, security middleware, rate limits, maintenance gate, and route registration.
- Relevant tests, especially `tests/api-contract.test.js`, permission tests, and database tests.

ULLMS uses Node.js, Express, plain server-rendered HTML, and browser JavaScript. The browser reaches database-backed functionality through JSON routes; browser scripts must not access SQL, database drivers, or secrets directly.

## 2. Keep APIs in the correct layer

- Put JSON endpoints in the matching `api/*.js` module.
- Register modules through `api/index.js`.
- Add every route to `api/registry.js` with its exact method, path, access level, summary, request body (if any), and response behavior.
- Use `lib/portal-store.js` and the appropriate focused store module for database operations.
- Keep SQL and data ownership checks out of browser JavaScript.
- Keep page rendering in `pages/`; do not make an API route return HTML except for an explicitly documented API index behavior.
- Reuse existing route groups and conventions instead of adding another server or parallel API router.

The API registry is part of the contract: it feeds the API index, 404/405 behavior, and tests. A route is incomplete until code, registry, and tests agree.

## 3. Define the contract before coding

For each endpoint, write down:

- Method and exact path.
- Who may call it: public, guest, signed-in student, representative, staff, manager, admin, developer, or scheduled job.
- Required and optional query/body fields.
- Field types, length limits, valid choices, and normalization.
- Success status and JSON shape.
- Validation, authentication, authorization, conflict, not-found, throttling, and server-error responses.
- Cache behavior and whether the data is private.
- Side effects, audit events, notifications, and cache invalidation.

Use clear, predictable JSON. Do not return HTML, full database rows, stack traces, credentials, session tokens, or private data by accident.

Avoid success responses that are ambiguous. Use stable, explicit fields such as `ok`, `items`, `count`, or a domain-specific result when appropriate.

## 4. Strict request validation

Use existing readers in `lib/api-validate.js`:

- `parseId` for positive safe integer IDs.
- `parseFlag` for explicit boolean values.
- `cleanString` for bounded strings.
- `parseBounded` for bounded whole numbers.

Never trust Express body/query values because they came from a browser. Reject arrays, objects, booleans, exponent notation, whitespace-padded numbers, unsafe integers, unexpected fields, oversized content, invalid enum values, and malformed dates where the contract does not allow them.

Do not rely on `Number(value)` for untrusted request data. For example, `Number(true)`, `Number([5])`, and `Number('1e1')` produce numbers even though they are not valid plain numeric IDs.

Validate:

- Required values and field types.
- Maximum lengths and allowed formats.
- IDs and ownership.
- Allowed state transitions.
- Cross-field consistency.
- Date/time values and the relevant timezone.
- Arrays, item counts, and duplicates.

Treat user-supplied text as untrusted. Escape text when rendering HTML; never concatenate unescaped user data into SQL or HTML.

## 5. Authentication, authorization, and data scope

- Enforce authentication on the server for every private endpoint.
- Enforce the exact role/capability in `lib/permissions.js` or the established workspace auth helper.
- Do not treat a hidden button, sidebar entry, URL name, query parameter, or client-provided role as authorization.
- Verify record ownership and assignment scope in the data query or store method itself.
- Do not accept an owner ID from the client when the server can derive it from the authenticated session.
- Prevent cross-account IDOR: test a second user's record ID and confirm it cannot be read or modified.
- Keep Admin, Developer, Manager, Moderator, Support, Lecturer, Translator, Representative, and Student boundaries intact.
- For cookie-authenticated POST/PUT/PATCH/DELETE routes, preserve same-origin and CSRF protections used by the relevant page/API flow.
- Use route-appropriate rate limits for login, reset, bulk, write, and expensive endpoints.
- Use `Cache-Control: no-store` for private or sensitive data. Never place private responses in the public CDN cache.

For public endpoints, return only the minimum data needed by the public page. Do not expose whether a private account or email exists.

## 6. Database and performance rules

- Use the existing `portalStore` methods and database abstraction.
- Support PostgreSQL and MySQL/MariaDB through the established database layer. Do not write a PostgreSQL-only query in a path that must run on MySQL.
- Use parameterized SQL placeholders; never interpolate request values into SQL.
- Keep transactions for multi-row operations that must succeed or fail together.
- Add necessary indexes for frequent filters, joins, ownership checks, and ordering.
- Paginate lists and set a safe maximum page size.
- Avoid N+1 query patterns on large lists.
- Fetch only required columns and return only required JSON fields.
- Invalidate the relevant memo/public cache after successful writes.
- Use explicit date/time handling; store and compare dates according to the existing database conventions and named business timezone.
- For schema changes, update PostgreSQL and MySQL install/upgrade paths and schema tests.

Do not create a new database, separate Node process, or alternate data store for a feature that belongs in the main relational database.

## 7. Error and status-code behavior

Use the shared API error pipeline in `api/guards.js`. It already provides JSON responses for unknown API addresses, wrong methods, malformed JSON, oversized bodies, and unexpected errors.

Follow these conventions:

- `200` for successful reads/updates where appropriate.
- `201` when a resource is created.
- `204` when success intentionally has no response body.
- `400` for malformed or invalid client input.
- `401` for a missing/invalid authentication session.
- `403` for an authenticated caller without permission or an origin/CSRF failure.
- `404` when the addressed resource is unavailable to the caller, without leaking its existence across accounts.
- `409` for a conflict or invalid current state.
- `413` for an oversized body.
- `429` for rate limits.
- `503` for temporary dependency/database/service unavailability.
- `500` for unexpected server failures.

Do not return stack traces, SQL errors, tokens, passwords, private email data, or internal configuration. Server logs should use the request ID and avoid sensitive request values.

Keep API responses consistently JSON. Do not manually add an HTML error page under an API route.

## 8. Caching and browser integration

- Public data may use the established public cache only when it is genuinely identical for all visitors and contains no private data.
- Private/session-dependent data must use `no-store`.
- Do not cache a response whose content depends on a cookie in a shared cache.
- Browser scripts should use `fetch` with the correct credentials behavior, parse the JSON contract, and handle non-2xx responses.
- Provide a useful loading, empty, success, offline, and retry state where relevant.
- Prevent duplicate writes on repeated clicks.
- Keep endpoint paths and field names synchronized between browser code, API implementation, registry, and tests.

## 9. Tests and documentation

For every changed API, add or update tests for:

1. Exact route registration and API registry consistency.
2. Allowed and disallowed HTTP methods (including OPTIONS where applicable).
3. Missing, malformed, wrong-type, too-long, and oversized inputs.
4. Unauthenticated and unauthorized callers.
5. Another user's record ID and wrong ownership/scope.
6. Success response shape and status code.
7. Not found, conflict, rate limit, dependency outage, and unexpected error behavior as relevant.
8. Cache headers and sensitive-field exclusion.
9. Side effects, audit events, and cache invalidation.

Run:

```bash
npm test
npm run check
npm run audit
```

For database changes, verify both MySQL/MariaDB and PostgreSQL install/upgrade scripts. Run real database tests if configured. If no real database is available, clearly distinguish static/unit tests from actual migration verification.

## 10. Completion checklist

- [ ] API contract is defined and matches implementation.
- [ ] Route is in the correct module and registered in `api/index.js`.
- [ ] Exact method/path/access/body/response is in `api/registry.js`.
- [ ] Request data uses strict validation.
- [ ] Server-side authentication, permissions, and ownership are enforced.
- [ ] SQL is parameterized and works on supported database engines.
- [ ] Private responses are not publicly cached.
- [ ] Errors are JSON and reveal no internal details.
- [ ] Browser code uses only the documented API contract.
- [ ] Tests cover both success and relevant failure/security paths.
- [ ] Database migrations and indexes are updated where required.
- [ ] Actual checks and any unavailable verification are reported honestly.
