---
name: mobile-layout
description: Maintain the student portal's phone and tablet layout (drawer, bottom dock, footer flow). Use before changing the student sidebar, floating buttons, or mobile CSS on /account pages.
---

# Student portal mobile layout

## Files
- `pages/css/portal-mobile.css`: all rules, inside `@media (max-width: 900px)` (plus reduced-motion and print). Load it after the other student stylesheets.
- `pages/js/portal-drawer.js`: drawer behaviour. Load it after `portal-menu.js`.
- Used by `/account`, `/account/learn`, `/account/settings` (`pages/account.jsx`) and `/account/public` (`lib/public-resources.js`).

## How it works
- The script sets `html.has-portal-drawer` up to 900px (same breakpoint as the public header) and `html.portal-drawer-open` while open.
- The existing `aside.portal-sidebar` is restyled, never copied or moved. `portal-menu.js` still draws its contents.
- While open, everything outside the drawer is `inert` and the page does not scroll.
- The floating controls form a bottom dock of height `--portal-dock`; the body reserves that space.
- Without the script (or without `inert` support) the older in-page "Menu" fold still works.

## Rules
- Keep season and special-day styles away from these files. Use theme tokens only, no raw hex.
- Do not give `.portal-content` `flex: 1 1 0` in a column layout: it locks the height and the footer covers content.
- Anything pinned to the bottom of the screen must use `bottom: var(--portal-dock)`.
- The server rewrites `:is()` into separate selectors, so do not rely on an id inside `:is()` for specificity.
- A rule on `.portal-sidebar ul li a span` also reaches Pin Board text; check pinned links after menu changes.
- The older student stylesheets are close to the 40 KB gzip test limit, so add mobile rules here.

## Check after changes
Open the drawer on a short screen (375x667) and confirm it scrolls to Log out. Check 320, 390, 768, 844x390 and a desktop width, a dark theme, and `npm run check`.
