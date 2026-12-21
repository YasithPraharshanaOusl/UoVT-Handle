---
name: special-day-effects
description: Design, implement, and maintain ULLMS birthday and calendar-based celebration effects for New Year, Sinhala/Tamil New Year, religious festivals, Poya days, awareness days, and other special occasions. Use whenever adding or changing date-driven banners, decorative themes, animations, event calendars, or Admin event-date settings.
---

# ULLMS Special-Day Theme Effects Skill

Use this skill whenever adding, changing, reviewing, or debugging a **special-day celebration effect** in ULLMS. This includes birthday effects and calendar-driven events such as New Year, Sinhala & Tamil New Year, Vesak, Poson, Esala Poya, Ramadan, Thai Pongal, Christmas, Deepavali, Maha Shivaratri, Women's Day, Men's Day, Valentine's Day, and Teachers' Day.

The goal is one maintainable event engine with reusable visual styles—not a separate page and duplicated JavaScript implementation for every celebration.

## 1. Inspect the existing system first

Before editing, inspect:

- `pages/js/birthday.js` and `pages/css/birthday.css` — current birthday visual behavior.
- `api/birthday.js` and `lib/birthday.js` — birthday API, Sri Lankan date handling, and personal birthday logic.
- `server.js` — the rules that load birthday assets, exclude staff routes, and account for CDN/edge caching.
- `pages/js/theme-boot.js`, `pages/css/tokens.css`, `pages/css/theme.css`, and `docs/DESIGN-SYSTEM.md` — theme architecture and semantic tokens.
- `lib/settings-store.js`, the Admin settings pages, and store/schema conventions — persistent annual event-date settings.
- `api/public.js`, `api/index.js`, and `api/registry.js` — public calendar API patterns.
- Existing tests for birthday, staff isolation, API contracts, cache behavior, and theme contrast.

Preserve the birthday experience unless the requested change explicitly replaces or redesigns it. Do not silently remove personal birthday greetings, age calculations, once-per-day greeting behavior, or existing birthday-specific access rules.

## 2. Use one reusable event engine

Preferred architecture:

- **Event catalogue:** one data definition per event with a stable ID, display name, icon/ornament choice, message, date rule, and effect variant.
- **Date resolver:** a shared function that decides which events are active for a given date.
- **Annual schedule:** persisted data for dates that change every year.
- **Public status endpoint:** a small JSON response that returns only active event metadata.
- **Browser effect loader:** one lightweight script that requests active events, sets a safe semantic event attribute on the root, and renders the shared greeting/banner.
- **Shared visual stylesheet:** one CSS file with reusable effect variants and event-specific token overrides.
- **Admin management:** a simple way to enable/disable an effect and set annual observed dates without changing source code.
- **Tests:** pure date-resolution tests plus API, theme, accessibility, and workspace-isolation checks.

Do not create a separate page, stylesheet, script, database table, or copy-pasted animation for every event unless a genuinely different workflow or asset requires it.

Prefer stable event IDs such as `new-year`, `vesak`, `poson`, `thai-pongal`, `deepavali`, `ramadan`, `valentines-day`, and `teachers-day`. Keep IDs independent of display labels so the wording can be translated or improved without breaking stored schedules.

## 3. Calendar and timezone correctness

Use `Asia/Colombo` as the default calendar timezone for the Sri Lankan portal. Compute "today" in that timezone on the server; do not rely solely on the visitor's device timezone.

Separate date rules into two groups:

### Fixed annual dates

These repeat every year, for example:

- New Year's Day — 1 January.
- Thai Pongal — normally 14 January; verify local observance if the schedule is being presented as an official holiday.
- Valentine's Day — 14 February.
- International Women's Day — 8 March.
- Sri Lankan Sinhala & Tamil New Year — 14 April (use an Admin override when local observance differs).
- International Men's Day — 19 November.
- Christmas Day — 25 December.
- Sri Lanka Teachers' Day — 6 October (make the date configurable for a different audience).

Do not infer that every country observes the same date for a named event.

### Variable or observed dates

Poya days and lunar/religious observances can change by year, locality, or authority. Examples include Vesak Poya, Poson Poya, Esala Poya, Ramadan/Eid-related observances, Deepavali, and Maha Shivaratri.

- Do not hard-code one Gregorian date as the permanent date for these events.
- Store the observed date for each year and allow an authorized Admin to update it.
- Where an event spans multiple days (for example, Ramadan), store its observed start date and a clearly defined duration or an explicit end date.
- Do not invent dates for future years. Use a reliable calendar source or Admin-provided observed dates.
- Do not display the effect early or keep it active after its configured date range.
- Use date-only values (YYYY-MM-DD) where only the calendar day matters; avoid UTC midnight conversion bugs.
- Test year boundaries, leap years, local midnight, and browser/server timezone differences.

The effect resolver must be deterministic for a supplied date and schedule so it can be unit-tested without waiting for a real festival.

## 4. Event-specific design without duplicated code

Use a small set of reusable visual families, for example:

- **Celebration / fireworks:** New Year, birthday.
- **Traditional harvest:** Thai Pongal, Sinhala & Tamil New Year.
- **Lantern / light:** Vesak, Deepavali, Christmas.
- **Calm reflection:** Poya days, Ramadan, Maha Shivaratri.
- **Appreciation / recognition:** Women's Day, Men's Day, Teachers' Day.
- **Warm connection:** Valentine's Day.

These are starting directions, not a requirement to use the same palette for every event. Each event can choose a controlled variant, but all effects should use one shared renderer and a documented variant map.

Visual principles:

- Make the effect noticeable but do not obstruct learning or account tasks.
- Prefer a compact greeting banner, subtle page accent, and one optional short celebration animation.
- Do not add a full-screen overlay, sound, autoplay media, or repeatedly opening modal by default.
- Keep primary navigation, form controls, cards, dialogs, and page text fully readable.
- Do not use emoji as the only meaningful content; provide a readable event name and message. Decorative icon/emoji elements must be hidden from assistive technology where appropriate.
- Avoid stereotypes or insensitive imagery when handling religious, ethnic, national, or awareness days.
- Use inclusive, neutral wording; do not imply that every visitor celebrates a particular religious event.
- Do not turn an awareness day into a sales/marketing promotion.

## 5. Theme and design-system integration

Follow `.claude/skills/theme-design/SKILL.md` and `docs/DESIGN-SYSTEM.md`.

- Consume existing `--t-*` semantic tokens for surfaces, text, borders, accents, feedback, and focus.
- Keep effects legible under Light, Dark, Night/warmth, and all relevant tone themes.
- Do not add a second user theme selector, new theme storage key, or competing theme boot system.
- Keep special-day event identity separate from `data-theme`, `data-tone`, `data-style`, and `data-text-size`.
- Use a separate semantic attribute such as `data-special-day` or a class on the effect component. Do not overwrite the user's selected palette.
- Scope selectors narrowly to the banner/effect component and approved public/student page regions.
- Never restyle unrelated Admin, Developer, Support, Management, Moderator, Lecturer, or Translator workspaces.
- Keep birthday's existing staff/representative isolation unless the user explicitly asks to change it.
- Check foreground/background token pairs and focus states in both light and dark themes.

### 5.1 Standard-layout contract for every special-day theme

The existing ULLMS Standard Theme is the fixed layout foundation for every special-day effect.

- Do not change fonts, text sizes, weights, line heights, letter spacing, content widths, container widths, gutters, padding, margins, gaps, grid/flex definitions, component dimensions, or responsive breakpoints.
- Do not create a seasonal version of a page or import an entire UI kit's standalone layout. Use UI kits as visual references and sources of decorative assets only.
- Position artwork, lights, flowers, glows, halos, and particles as non-flow decorative layers inside existing containers. Use `position:absolute` or `position:fixed`, `pointer-events:none`, and `aria-hidden="true"` with empty alt text for decorative images.
- Read existing `--t-*` tokens; never redefine the user's theme tokens or theme preference attributes. Event-specific accent variables belong under the event's `data-special-day` selector.
- Do not add login/sign-in buttons, navigation links, theme controls, or other interactive UI simply because a reference mockup contains them.
- Add regression tests that fail when special-day CSS changes Standard Theme geometry or typography. Compare Standard and special-day renderings at desktop, tablet, and mobile sizes.

## 6. Performance, privacy, and cache behavior

- Keep the browser effect loader small and avoid unnecessary animation libraries or dependencies.
- Reuse a cached active-event response for a short, appropriate period; refresh around the local date boundary.
- Make the API response small and include only active event IDs, names, messages, and necessary display metadata.
- The public calendar must not reveal birthdays, names, ages, or other personal account details.
- Personal birthday status must remain on the existing authenticated birthday endpoint and must not be merged into a public special-day calendar.
- Do not put personal birthday data or private user details in localStorage or a shared cache.
- Treat event labels/messages as untrusted text when rendering; use `textContent` or escape them safely, not `innerHTML`.
- Ensure multiple active events resolve predictably without overlapping banners or repeated modal dialogs.
- Respect `prefers-reduced-motion: reduce`; animations must stop or become static.
- Do not create continuous CPU-heavy canvas animations. If particles are used, keep the count and duration bounded, clean up nodes, and avoid blocking pointer/keyboard input.
- Do not add sound, autoplay, or unexpected vibration.

## 7. Admin controls and annual maintenance

An Admin-facing event manager should make the system usable without code edits.

At minimum, allow an authorized Admin to:

- Enable or disable each event effect independently.
- Set or correct variable observed dates for a selected year.
- Configure start/end or duration for multi-day events.
- Preview an event without waiting for its real date (preview must not be public to other visitors).
- Adjust the greeting copy where the product supports editable content.
- See which dates are fixed and which need an annual update.

Protect all write operations with existing Admin authentication, permission, CSRF, validation, rate-limit, and audit patterns. Never trust a posted role, event ID, date, duration, or enabled flag without server validation.

Keep the default event schedule safe: a missing or malformed date must disable only that event, not break every public page. Preserve earlier valid schedules when rejecting bad updates.

## 8. Accessibility and content rules

- Use a semantic `aside` or other appropriate landmark for a non-critical greeting banner.
- Use `role="status"` only for a concise update that should be announced politely; do not force screen readers to re-read a long decorative message on every navigation.
- Mark decorative artwork as `aria-hidden="true"`.
- Do not trap focus in a banner. A dismiss button, when present, must have a clear accessible name and restore focus sensibly.
- Do not flash, blink, rapidly pulse, or use high-frequency animation.
- Keep all text readable and translatable.
- Provide culturally respectful, short messages and allow language-aware copy where the existing localization system supports it.

## 9. Required tests

Add pure unit tests for the date resolver:

- Fixed dates across multiple years.
- Admin overrides for variable dates.
- Poya and other annual dates do not activate when an override is missing.
- Multi-day durations and exact end boundaries.
- Invalid dates, invalid event IDs, malformed schedules, and unsupported years.
- Overlapping events on the same date.
- Colombo date conversion around UTC/local midnight.
- Leap-year behavior.

Also test:

- The public API returns only active event metadata and uses the correct cache policy.
- Personal birthday data never appears in the public special-day API.
- The effect loader safely handles missing API, malformed JSON, no active events, and multiple active events.
- Staff routes and workspaces remain isolated.
- Light and Dark/tone themes remain legible.
- Reduced-motion users receive a static/non-animated effect.
- No browser script calls unregistered API routes.

Run:

```bash
npm test
npm run check
npm run audit
```

Run actual browser inspection on public/student pages at desktop and mobile widths when available. Do not claim visual QA when screenshots/browser access were unavailable.

## 10. Completion checklist

- [ ] A single shared event engine serves all special days.
- [ ] Each event has a stable ID and documented date rule.
- [ ] Colombo timezone is used for the Sri Lankan calendar.
- [ ] Variable/lunar dates are configured annually rather than guessed or hard-coded.
- [ ] Birthday remains personal and separate from public event metadata.
- [ ] Admin can manage annual dates and enabled states through protected controls.
- [ ] Special-day visuals do not overwrite the user's theme preference.
- [ ] Light, Dark, tone themes, Sinhala, and English remain readable.
- [ ] Staff/workspace isolation is preserved.
- [ ] Animation is bounded and respects reduced motion.
- [ ] Unit, API, security, and relevant visual tests pass or outstanding checks are stated.

## 10. Shared artwork map and kit integration

When a new UI kit ZIP is supplied:

1. Inspect its README, asset manifest, skill, cultural guidance, SVGs, optimized images, and accessibility notes before copying anything.
2. Treat mockups as visual references only. Never copy standalone page structure, navigation, typography, button dimensions, card grids, dashboard sections, forms or theme settings into ULLMS.
3. Import only relevant original SVG/WebP/JPG artwork into `public/images/special-days/<event-id>/`. Prefer optimized variants over multi-megabyte source images.
4. Add one event entry to the shared `EVENT_ARTWORK` map in `pages/js/special-day-effects.js`; keep the calendar API/date resolver and shared banner/decoration renderer.
5. Put event-only accents in `pages/css/special-day-theme-layers.css`. Use `--t-*` tokens as read-only values. Never add a theme selector, overwrite user theme tokens, or declare geometry/type on Standard Theme component roots.
6. Add tests for catalogue coverage, every referenced asset, SVG validity, Standard Theme geometry, keyboard focus, reduced motion, pause behavior, and staff/birthday separation.
7. Respect cultural and privacy requirements. Never assume all learners celebrate an event or collect religious practice, relationship status, family details, health information or other sensitive data.

`EVENT_ARTWORK` must cover every date in `SPECIAL_DAYS`, except Christmas and Sinhala & Tamil New Year which retain their established specialized artwork functions. Esala Poya may reuse the restrained Poson/Poya artwork family. An event with no verified local image must use an original or neutral vector accent, not a guessed external image.

### Shared preview and artwork placement

- Admin can privately preview every allowlisted calendar occasion through the read-only protected API, even if the occasion is off-calendar or disabled. Never change public activation dates for QA.
- Place non-Christmas, non-Avurudu ornaments in a shared clipped upper strip in the existing landing padding (64/48/40px for desktop/tablet/mobile), not behind content. Larger Vesak/Poson lanterns may occupy only the verified outer gutter on wide desktops. Poya days use restrained lantern sway and moon glow, no floating particles. Keep other ambient particles to six maximum in the strip or banner.
- Pause all decoration animation on a hidden tab, preserve static decorations under reduced motion, and leave Christmas-specific snowfall and Avurudu-specific scenes intact.

### Approved premium occasion art
- New Year uses the supplied midnight-fireworks WebP, existing radial stars and lights. Vesak uses repository moon, lantern and lotus SVGs. Poson uses the supplied Mihintale backdrop and repository lantern/lotus assets. Esala uses only the text-free heritage scene extracted from the supplied full-page mockup, plus the existing Poya wheel/lotus motifs.
- The four editions use an optional shared stylesheet loaded only for the featured occasion. Keep user dark/light preferences, use token-mixed accents and legible background scrims, and never replace the existing study content or geometry. No full mockup is shipped.
