# ULLMS Claude Skills

Use the specialist skill that matches the task. For changes spanning multiple areas, load every relevant skill rather than relying on one general guide.

| Skill | File | Use it for |
|---|---|---|
| Frontend design | [frontend-design/SKILL.md](./frontend-design/SKILL.md) | Overall interface quality, visual direction, usability and frontend implementation reviews. |
| Layout design | [layout-design/SKILL.md](./layout-design/SKILL.md) | Page structure, workspace shells, navigation, forms, tables, drawers and responsive layout. |
| Theme design | [theme-design/SKILL.md](./theme-design/SKILL.md) | Light/Dark modes, tone palettes, design tokens and theme-aware components. |
| Authentication UI | [authentication-ui/SKILL.md](./authentication-ui/SKILL.md) | Login, sign-up, forgot-password, reset-password, email verification and account recovery UI. |
| API development | [api-development/SKILL.md](./api-development/SKILL.md) | JSON endpoints, API contracts, request validation, authorization, errors and API tests. |
| Database development | [database-development/SKILL.md](./database-development/SKILL.md) | SQL queries, relational schemas, MySQL/MariaDB and PostgreSQL compatibility, migrations, transactions, backup/import and database tests. |
| Special-day effects | [special-day-effects/SKILL.md](./special-day-effects/SKILL.md) | Birthday and date-driven celebration banners, event themes, annual calendars and effects. |
| Sinhala–Tamil New Year UI | [sinhala-tamil-new-year-ui/SKILL.md](./sinhala-tamil-new-year-ui/SKILL.md) | Avurudu/Puthandu artwork, culturally respectful seasonal accents, live Admin previews and motion limits. |

## Skill selection rules

- Any visual page redesign: load **frontend-design**; add **layout-design** when structure or responsive behavior changes; add **theme-design** when colours, palette or theme-aware styles change.
- Any login/sign-up/recovery page work: load **authentication-ui**, plus the relevant frontend/layout/theme skills.
- Any JSON API work: load **api-development**. If it reads or writes relational data, also load **database-development**.
- Any relational database work: load **database-development**, even when no API route changes.
- Any birthday or calendar-driven celebration effect: load **special-day-effects**, plus **theme-design** when the effect changes appearance and **api-development/database-development** when its schedule is backed by data/API routes.

All guides are project-specific instructions. Inspect the actual current code before implementing; a skill file does not replace code review, tests, or verification.
