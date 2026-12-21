# ULLMS design system

How colours, themes and templates work in ULLMS. Brand spelling everywhere: **ULLMS**.

## 1. The three switches on `<html>`

| Attribute | Values | What it changes |
|---|---|---|
| `data-theme` | `light`, `dark` | Light or dark base palette (`color-scheme`). |
| `data-tone` | `none`, `rose`, `lavender`, `eyecare`, `sepia`, `ocean`, `forest`, `sunset`, `warm` (Night: with `data-theme="dark"`) | The colour palette. |
| `data-warmth` | `warm` | The amber low-blue-light layer (Eye care and Night). It is an overlay, never a palette. |
| `data-style` | `classic`, `modern`, `professional`, `bold`, `blossom` (none = standard) | The template: fonts, radius and its own `--st-*` palette. A template never reads a theme token. |
| `data-text-size` | `normal`, `large`, `xlarge` | Root font scale. |

`pages/js/theme-boot.js` is the only place that maps a saved choice to these attributes. It runs inline in `<head>` before the first paint.

## 2. Tokens (`pages/css/tokens.css`)

`tokens.css` is the **one** place where theme colours are written. Components read tokens; a theme only sets them.

| Token | Use | Pair it with |
|---|---|---|
| `--t-bg` | Page background | `--t-text`, `--t-muted` |
| `--t-surface` | Cards, navbar, panels, inputs | `--t-text`, `--t-muted` |
| `--t-surface-muted` | Quiet blocks inside a card, hover rows | `--t-text`, `--t-muted` |
| `--t-soft` | Chips, selected rows, soft accent fill | `--t-text`, `--t-accent-dark` |
| `--t-border` | Borders and dividers | — (3:1 against the surface) |
| `--t-text` | Body and heading text | on `--t-bg`, `--t-surface`, `--t-surface-muted`, `--t-soft` |
| `--t-muted` | Hints, labels, secondary text | the same four backgrounds, 4.5:1 or better |
| `--t-accent` | Buttons, active states, large text and icons | text on it is `--t-on-accent` |
| `--t-accent-dark` | Accent used as **text** (links) | on `--t-bg`, `--t-surface`, `--t-soft` |
| `--t-on-accent` | Text and icons on `--t-accent` | only on `--t-accent` |
| `--t-grad` | Hero and brand gradients | text on it needs a scrim |
| `--t-glow` | Soft accent shadow | — |
| `--t-focus` | Focus ring (3:1) | any background |
| `--t-overlay` | Dark scrim behind dialogs and text on images | — |
| `--t-success`, `--t-success-soft`, `--t-success-text` | Success: colour, background, text on the background | text on soft background 4.5:1 |
| `--t-warning`, `--t-warning-soft`, `--t-warning-text` | Warning: same three roles | same |
| `--t-danger`, `--t-danger-soft`, `--t-danger-text` | Danger: same three roles | same |

### 2.1 Shape, space, motion and layers (never colours)

Components read these instead of writing numbers. They are the same in every theme.

| Token | Value | Use |
|---|---|---|
| `--sp-1` … `--sp-8` | 4, 8, 12, 16, 24, 32, 48, 64 px | Gaps, padding and margins (a 4 px scale) |
| `--r-sm`, `--r-md`, `--r-lg`, `--r-pill` | 6, 10, 16 px, fully round | Corner radius: inputs and chips, cards, dialogs and sheets, pills |
| `--elev-1`, `--elev-2`, `--elev-3` | small, medium, large shadow | Cards at rest, menus and popovers, dialogs |
| `--dur-fast`, `--dur-base`, `--dur-slow` | 120, 200, 320 ms | Hover and focus, most changes, larger panels. All become about 0 when the system asks for reduced motion |
| `--ease` | one curve | Every transition and animation |
| `--z-sticky`, `--z-drawer`, `--z-modal`, `--z-toast`, `--z-loader` | 100, 300, 400, 500, 900 | The only layer numbers a stylesheet should use |

Stylesheets already on these tokens: `loading.css` (spacing, radii, shadow, fade time) `support-widget.css` (spacing, radii, shadow; also `admin-storage.css`, `site-editor.css`, `team.css` and `workspace-chat.css`, spacing and radii only; values that are off the scale, such as 10, 11, 14 and 18 px, are left as written). Its `z-index: 5000` stays literal because `--z-loader` (900) would put the loader under the 1000 and 3000 layers in `global.css`; moving the layers is a separate step. Looping animations (the progress bar, the button ring) keep their own times; the tokens are for transitions.

## 3. Themes

Defined in `tokens.css`, one block each: Light (`:root`, the base), Dark (`html[data-theme="dark"]`), Night (`html[data-theme="dark"][data-tone="warm"]`), and the tones Rose, Lavender, Eye care, Sepia, Ocean, Forest and Sunset. A tone block only overrides what it changes; everything else comes from Light.

## 4. Rules

1. A component sets a colour only through a token, written with the old colour as fallback: `color: var(--t-text, #102a43)`. The fallback keeps pages that do not load `tokens.css` (admin, developer, support) unchanged.
2. A text colour and its background move together. A rule never has a token background with a fixed text colour, or the reverse. If a rule has a fixed light background (a paper-coloured sign-in page, a hero), its text keeps a fixed colour too.
3. White text on the accent uses `--t-on-accent`, never `#fff`.
4. Text on a gradient or an image sits on a scrim (`--t-overlay`).
5. No `!important` colour overrides, no inline colour styles.
6. Theme switching only transitions colour properties (`--t-fade`, about 220 ms) and is off with `prefers-reduced-motion`.

## 5. The checks that keep this true

- `node scripts/check-theme-contrast.js` (also in `npm test`): about 20 colour pairs in each of the 10 themes must reach 4.5:1 (3:1 for large text, icons and the focus ring). 7:1 is only reported.
- `tests/css-colour-ratchet.test.js`: the number of raw hex colours per stylesheet may only go down. A hex inside a token fallback is not counted. When you migrate a file, lower its number in `tests/css-colour-baseline.json`.
- `tests/theme-tokens.test.js`: every theme has the full token set, no other stylesheet defines a palette.
- `tests/design-system-doc.test.js`: every token in `tokens.css` and every theme block is described in this file.

## 6. How to add a theme

1. Add a block to `tokens.css` with the full colour set (copy Rose and change the values).
2. Add its name to the checker in `scripts/check-theme-contrast.js` and to `pages/js/theme-boot.js`.
3. Run `node scripts/check-theme-contrast.js` until it passes, then add the theme to this file.

## 7. How to migrate a stylesheet to tokens

1. Count: `npm test` prints the raw hex count of every file.
2. For each rule, map ink to `--t-text`, grey text to `--t-muted`, links to `--t-accent-dark`, white cards to `--t-surface`, pale cards to `--t-surface-muted`, blue chips to `--t-soft`, borders to `--t-border`. Keep the old colour as fallback.
3. Leave fixed designs alone (brand-colour buttons, heroes, sign-in palettes, template palettes in `styles.css`).
4. Open the real pages in all 10 themes before and after and compare text and background contrast.
5. Lower the baseline and add a line to `CHANGES.md`.

## 8. Template palettes (`pages/css/styles.css`)

The five templates define their own `--st-*` and `--rep-*` variables. They are palette definitions, like `tokens.css`, and are intentionally not moved onto theme tokens: a template must not depend on a theme.

## 9. Christmas edition (special-day palette, `pages/css/special-day-effects.css`)

During the seven Christmas days the special-day layer paints a festive edition of the public pages. It is a second palette on top of the tokens, not a theme of its own: it never sets `data-theme` or `data-tone` and never writes `--t-*` tokens.

- **Functional UI follows the theme.** Buttons, links, surfaces, ink and glows read `--t-accent`, `--t-text`, `--t-surface`, `--t-glow` and so on, so a theme switch recolours them with no extra code. The primary button is `--t-accent` into a slightly darker mix, so `--t-on-accent` text keeps its contrast in all 10 themes.
- **Festive colours are mixed from the theme.** `--xm-gold`, `--xm-red` and `--xm-green` start from `--t-warning`, `--t-danger` and `--t-success` and are nudged toward `--t-accent`, so Light, Dark, Ocean, Rose and the others each get their own Christmas. `--xm-deep` (the ribbon and info banners) is a deep green with a fixed cream ink (`--xm-on-deep`). `--xm-muted` is `--t-muted` mixed toward `--t-text` for copy that sits over the festive washes.
- **No raw hex.** Only `color-mix()`, `hsl()`, named colours and `var(--t-x, #fallback)`. The colour ratchet baseline for this file is 0.
- **Artwork is inline SVG** built in `pages/js/special-day-effects.js` and painted by the `xm-fill-*` / `xm-stroke-*` classes plus one hidden gradient sprite, so every colour is a palette variable. No images, no emoji art, no external fonts, no utility-class framework.
- **Scale.** Sizes are `rem`, so the text-size preference scales them. The hero headline is `clamp(3rem, 5.7vw, 5.75rem)`, body copy 1.0625-1.3125rem, buttons 3.5rem high.
- **Motion** is bounded, paused under `prefers-reduced-motion`, and can be paused by the visitor with the toggle in the ribbon (`html.festive-effects-off`).
- **Check** after any change: open the home page in all 10 themes at about 1440, 820 and 390 px and check text and background contrast of every text element (4.5:1, 3:1 for large text).
