---
name: sinhala-tamil-new-year-ui
description: Design and implement a premium, accessible Sinhala–Tamil New Year seasonal layer for ULLMS using the supplied local SVG artwork, while preserving the existing Standard Theme layout, typography, theme tokens, routes and workflows.
---

# Sinhala–Tamil New Year UI Skill

Use this skill whenever adding, changing, reviewing or debugging the Avurudu/Puthandu theme in ULLMS.

## Required references

Read:
- `references/new-year-palette.md`
- `references/vanilla-css-patterns.css`
- `references/AVURUDU_EFFECTS_GUIDE.md`
- `references/INSTALLATION_AND_INTEGRATION.md`
- `.claude/skills/special-day-effects/SKILL.md`
- `.claude/skills/theme-design/SKILL.md`

## ULLMS integration contract

1. ULLMS Standard Theme is the fixed layout foundation. Do not change component font family, font size, weight, line-height, letter-spacing, content/container width, padding, margin, grid/flex definitions, dimensions, navbar/footer, button geometry or responsive breakpoints.
2. Treat ZIP HTML pages and mockups as references only. Do not copy standalone navigation, hero grid, sections, cards, forms, typography or theme settings into ULLMS.
3. Import only suitable local SVG artwork into `public/images/special-days/avurudu-2027/`. Do not add remote images or animation frameworks.
4. Position seasonal illustrations as absolute, non-flow layers inside existing ULLMS containers. Use `pointer-events:none`, `aria-hidden="true"` and empty alt text for decorative images.
5. Read active `--t-*` tokens; do not redefine global theme tokens or replace `data-theme`, `data-tone`, `data-style` or text-size preferences.
6. Keep Sinhala and Tamil greetings equal in prominence and allow natural wrapping. Do not use a Latin-only display font for either script.
7. Use sunrise, raban, pahana, village swing, koha and betel-leaf motifs selectively. Prefer one clear focal point over a crowded screen.
8. Keep the mood warm, premium and appropriate for an official university learning platform—not a tourism poster, temple poster or cartoon game UI.
9. Use restrained gold dust, slow sway and soft glow only. No fireworks as the dominant motif, sound, autoplay media, full-screen confetti or forced scroll.
10. Respect `prefers-reduced-motion`, the existing festive-effects pause control and hidden-tab state. Decorative particles must remain bounded to the hero region.
11. Admin previews must use a protected, read-only Admin endpoint. Never modify the public event schedule or bypass permission checks to make a preview work.
12. Do not change authentication, routes, API contracts, calendar date resolution, database behavior or staff/birthday isolation as part of visual work.

## Required workflow

1. Inspect current homepage DOM, Standard Theme CSS, event engine and current Avurudu assets.
2. Read the ZIP skill, guides, overlay snippet, preview HTML and asset manifest. Select artwork—not standalone page components.
3. Implement the seasonal artwork on one existing page region at a time.
4. Add a protected read-only Admin trigger when live preview is needed; public visitors must remain date-driven.
5. Review desktop, tablet and 320–430px mobile sizes. Ensure art does not cover headings, CTAs or controls and does not cause horizontal overflow.
6. Check Light, Dark, tone settings, focus visibility, pause behavior and reduced motion.
7. Add asset, API-auth, Standard Theme geometry and lifecycle regression tests.
8. Report checks actually run. Do not claim visual verification unless the target application was opened and inspected.

## Completion checklist

- [ ] Standard Theme layout and typography are unchanged.
- [ ] Artwork is local, decorative, contained and non-interactive.
- [ ] No user-facing theme selector or global palette was introduced.
- [ ] Sinhala/Tamil text remains readable and balanced.
- [ ] No mobile overflow or content obstruction.
- [ ] Pause, hidden-tab and reduced-motion behavior work.
- [ ] Admin live preview is authenticated and read-only.
- [ ] Public calendar schedule and birthday/staff isolation remain unchanged.
- [ ] Relevant tests and live browser checks are reported honestly.
