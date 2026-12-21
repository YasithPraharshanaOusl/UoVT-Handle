---
name: avurudu-animations
description: Build lightweight, culturally respectful Sinhala–Tamil New Year animations for ULLMS using the existing Avurudu art, shared special-day lifecycle, and CSS/vanilla JavaScript only.
---

# Avurudu Animation Skill

Use this skill whenever adding, changing, reviewing, or debugging animated Sinhala–Tamil New Year artwork in ULLMS.

## Animation sequence and approved V4 assets

Retain the initial three effects:
1. **Pahana lighting:** show a warm glow and a small flame that gently ignites, flickers, and settles above the existing brass lamp. The flame must not look like an explosion or candle emoji.
2. **Sunrise:** reveal the existing sunrise illustration with a restrained upward emergence and soft, slow light pulse.
3. **Koha flight:** the right-facing bird enters fully from the left edge of the clipped landing, flies across its existing upper padding, exits fully at the right, then restarts offscreen on the left. Never alternate or reverse the flight. Use the same route for the fallback art and a static in-band pose when motion is disabled. Do not add sound or imply a real bird-call playback.

The approved V4 studio integrates six original local SVG scenes. Its sprite lives at `public/images/special-days/avurudu-2027/avurudu-studio.svg`; the sampled transform keyframes live at `pages/css/avurudu-studio-motion.css`. The same renderer lazy-loads them only on the Avurudu homepage. The existing art is a graceful fallback.
- Koha and visible sunrise occupy the upper hero band. Swing and raban occupy the outer gutters on wide screens and a small upper band at intermediate widths; hide them on narrow mobile screens.
- Tug of war sits in the existing resource-section bottom padding; the food platter sits in the CTA-section bottom padding.
- Use at most six drifting petals and a soft warm glow; the former golden dust effect is no longer rendered.
- Admin controls each decoration using the existing calendar JSON, with a protected preview of saved settings or all effects. Public activation remains date-driven.

## Technical rules

- Read `.claude/skills/sinhala-tamil-new-year-ui/SKILL.md`, `.claude/skills/special-day-effects/SKILL.md`, and the Avurudu effect guide before editing.
- Use the current `decorateAvuruduHome()` renderer, existing hero ornaments and existing decorative regions. Do not create a second animation runtime or add a library.
- Keep all art absolute, decorative, `pointer-events:none`, and `aria-hidden=true`; never add layout flow or change Standard Theme dimensions, typography, spacing, breakpoints, navigation, footer, or routes.
- Animate only `transform` and `opacity`; use a small soft glow where needed. Avoid flashing, rapid strobing, large blur filters, canvas, audio, video, and full-screen effects.
- Keep the koha flight inside the clipped hero landing upper band. Check that it does not cross over or reduce contrast of headings, CTAs, or controls.
- Reuse the local SVG assets. The lamp SVG should represent the brass lamp body; create the flame as a separate CSS layer so the flame can animate independently.
- All animations must stop under `prefers-reduced-motion: reduce`, the existing festive-effects pause setting, and hidden-tab state. No extra timers or listeners.
- Keep animation loops slow and GPU-friendly. Avoid animating layout properties such as `top`, `left`, `width`, or `height`.
- Preserve Sinhala and Tamil greeting parity and all existing protected Admin preview behavior.

## Verification

- Add regression tests for each animation selector/keyframe, reduced-motion fallback, pause/hidden-tab handling, and preservation of the Standard Theme layout contract.
- Run `npm test`, `npm run check`, and `npm run audit`.
- Inspect the protected live preview at desktop and mobile widths when browser access is available. Do not claim visual QA unless the page was actually inspected.
- Commit directly to `main` only when that is the user's established instruction; GitHub is the deployment source and Vercel auto-deploys on push. Never trigger a separate manual Vercel deployment for a Git-connected project.
