# Avurudu visual effects guide

## Principles

Effects support the festive atmosphere without competing with content. ULLMS must still feel like a polished university learning portal first.

## Approved effects

- **Sunrise glow:** one soft radial glow behind hero artwork; animate opacity/transform only and keep text contrast independent.
- **Gold dust:** low-density, slow-moving points in the hero background only; maximum 24 particles; no large DOM particle lists.
- **Leaf drift:** optionally two or three small betel-leaf silhouettes at low opacity, away from text and controls.
- **Garland/raban sway:** rotation range around 1–2 degrees with a long duration.
- **Soft highlight:** one slow opacity pulse; no flashing or high-contrast strobing.

## Motion limits

Use `transform` and `opacity`; avoid animating `top`, `left`, `width` or `height`. Keep loops low-cost and restricted to the existing hero region. No sound, autoplay video, forced scrolling, cursor trails, full-screen confetti or fireworks.

## Reduced motion and lifecycle

Every animation needs a `prefers-reduced-motion: reduce` fallback. Hide floating particles and show static artwork in reduced-motion mode. Pause effects when the tab is hidden and stop any animation loop on pagehide. Prefer ULLMS's shared special-day lifecycle rather than a second independent animation runtime.
