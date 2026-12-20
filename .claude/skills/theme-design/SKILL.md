---
name: theme-design
description: Design, apply, audit, and extend ULLMS colour themes and visual theme variants while preserving the existing design-token architecture, contrast requirements, and workspace boundaries. Use whenever a task changes theme colours, palette, light/dark appearance, theme-aware components, or theme settings.
---

# ULLMS Theme Design Skill

Use this skill for **colour systems and theme-aware appearance**. It defines how the interface looks across supported themes, not where content is positioned. For page structure and spatial composition, also use the `layout-design` skill. For general component quality, use `frontend-design`.

## 1. Understand ULLMS theme architecture first

Read and follow:

- `docs/DESIGN-SYSTEM.md`
- `docs/UI-UX-DESIGN-STANDARDS.md`
- `pages/css/tokens.css`
- `pages/js/theme-boot.js`
- `pages/css/theme.css` and the relevant component stylesheet

Do not invent a parallel theme system.

ULLMS separates these concepts:

- `data-theme`: base light/dark mode.
- `data-tone`: palette tone (including the supported tone names).
- `data-warmth`: warm low-blue-light overlay; it is not a palette.
- `data-style`: visual template/style family, not a user colour theme.
- `data-text-size`: text scale.

The existing theme boot script is the source of truth for mapping saved preferences to root HTML attributes. Do not add a second theme switcher or duplicate preference storage.

## 2. Theme vs template vs workspace identity

Keep these concepts separate:

- **Theme** changes the colour palette and light/dark appearance.
- **Template/style** changes the visual treatment defined by the existing `--st-*` / `--rep-*` palette and style rules.
- **Workspace identity** provides a stable shell and operational visual language for Admin, Management, Moderator, Support, and user-facing areas.

A page must not invent a new theme just because it belongs to a different workspace. A workspace can have a consistent identity while respecting the applicable theme system.

Do not silently change template choices, user preferences, theme names, storage keys, or theme boot behavior during a page redesign.

## 3. Existing theme token contract

The file `pages/css/tokens.css` is the single source of truth for theme colour tokens. Components should consume tokens rather than define competing palettes.

Use the existing token roles:

- `--t-bg`: page background.
- `--t-surface`: primary cards, panels, navigation, and controls.
- `--t-surface-muted`: secondary surfaces and quiet regions.
- `--t-soft`: selected/soft accent backgrounds.
- `--t-border`: borders and dividers.
- `--t-text`: primary text.
- `--t-muted`: secondary text and hints.
- `--t-accent`: primary interactive colour, large emphasis, and icons.
- `--t-accent-dark`: accent when used as text.
- `--t-on-accent`: foreground on accent surfaces.
- `--t-grad`: approved brand/hero gradient.
- `--t-glow`: subtle accent glow.
- `--t-focus`: visible focus ring.
- `--t-success`, `--t-success-soft`, `--t-success-text`: success state.
- `--t-warning`, `--t-warning-soft`, `--t-warning-text`: warning state.
- `--t-danger`, `--t-danger-soft`, `--t-danger-text`: danger state.
- `--t-overlay`: scrim for dialogs and text over imagery.

Use spacing, radius, elevation, motion, and layer tokens for shape and structure. They are not colour tokens and must not be redefined as theme palettes.

Where a stylesheet may load without `tokens.css`, preserve its established fallback values, e.g. `color: var(--t-text, #18324d)`. Check the actual stylesheet load order before assuming a token is available.

## 4. Designing a new page to work across themes

For every new or redesigned component:

1. Identify the semantic role of each surface and text element.
2. Use token pairs that are designed to work together.
3. Keep foreground and background choices coupled. Never place a token background behind a fixed foreground colour that becomes unreadable in another theme.
4. Use `--t-on-accent` on `--t-accent`; use `--t-accent-dark` for accent text on ordinary surfaces.
5. Use semantic success, warning, and danger tokens rather than arbitrary green, amber, and red.
6. Do not rely on colour alone to communicate status; include text, icon, or another cue.
7. Use borders and shadows sparingly to establish surface hierarchy.
8. Check hover, focus, active, selected, disabled, loading, validation, and error states in each relevant theme.
9. Ensure charts, badges, tables, form controls, overlays, and empty states remain legible.
10. Keep fixed brand artwork or deliberately fixed sign-in palettes only when the design system explicitly treats them as fixed.

Avoid hard-coded white/black text, hard-coded light surfaces, and fixed pale borders in theme-aware components unless both foreground and background are intentionally fixed together.

## 5. Palette direction and visual character

When asked to create a visual direction or a new theme proposal:

- Start with the purpose and audience, not a colour trend.
- Define a compact palette with roles: background, surface, primary text, muted text, accent, and semantic feedback.
- Use one dominant accent and restrained supporting colours.
- Keep operational interfaces calm and readable. Use saturated colours for primary actions, active navigation, and meaningful states—not for every card.
- Avoid rainbow dashboards, excessive gradients, glass effects, glowing borders, and multiple competing accent colours.
- Ensure the palette works with real content, including long text, tables, charts, form controls, and mixed Sinhala/English strings.
- Present a palette proposal first if the user asks for a concept; do not alter the actual theme implementation until the user asks to implement it.

Never add a new theme name, preference option, storage key, or template name as an incidental styling change.

## 6. Adding or changing a supported theme

Only when explicitly requested:

1. Update the appropriate theme block in `pages/css/tokens.css`. Do not place palette definitions in component stylesheets.
2. Update the supported theme list and mapping in `pages/js/theme-boot.js` only when the new theme is intended to be selectable by users.
3. Update the contrast checker in `scripts/check-theme-contrast.js`.
4. Update `docs/DESIGN-SYSTEM.md` with the theme's purpose and token behavior.
5. Update relevant preference UI only if the user-facing theme choice must be selectable.
6. Keep `data-warmth` separate from palette selection.
7. Do not change existing theme names, storage keys, or fallback behavior without explicit need.
8. Run `node scripts/check-theme-contrast.js` and the relevant tests.

A palette block alone does not make a theme complete. It must be selectable (if intended), documented, contrast-checked, and tested.

## 7. Contrast and accessibility

Follow WCAG contrast targets used by the project:

- Normal text: at least 4.5:1.
- Large text and meaningful UI graphics: at least 3:1.
- Focus indicators must remain clearly visible against adjacent surfaces.
- Disabled controls may be visually muted but must remain understandable.

Run:

```bash
node scripts/check-theme-contrast.js
npm test
```

Do not bypass failing contrast checks by weakening the checker or changing expected values without a justified design-system change.

Test at least Light and Dark, plus each tone that can affect the component. Check selected, hover, focus, error, warning, and success states. If a theme or browser cannot be inspected, state that clearly.

## 8. Workspace and stylesheet boundaries

- Scope theme-aware component rules to the correct workspace root or component.
- Do not use broad selectors that alter Admin, Management, Moderator, Support, or public pages unintentionally.
- Preserve workspace-specific shell colours where the product intentionally keeps them fixed.
- Before using tokens in a workspace stylesheet, confirm that `tokens.css` is loaded on that page.
- Do not assume the staff/workspace pages receive the same user preference behavior as student-facing pages; inspect `theme-boot.js` and the page head.
- Never change authorization, routes, business logic, or data handling as part of theme work.

## 9. Theme review checklist

- [ ] Existing ULLMS theme architecture is reused.
- [ ] No duplicate or competing palette system was introduced.
- [ ] Foreground/background token pairs are correct.
- [ ] Normal text contrast is at least 4.5:1.
- [ ] Large text, icons, and focus indicators meet the applicable 3:1 target.
- [ ] Status is not communicated by colour alone.
- [ ] Inputs, tables, menus, drawers, dialogs, and notifications remain legible.
- [ ] Hover, active, focus, disabled, success, warning, and error states are checked.
- [ ] Light, Dark, and relevant tone themes are inspected.
- [ ] Workspace boundaries and fixed brand treatments are preserved.
- [ ] Contrast checker and relevant tests have been run.

If visual inspection or automated checks could not be run, report that honestly and mark the relevant verification as pending.
