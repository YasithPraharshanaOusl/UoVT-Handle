# Avurudu visual effects guide

## Principles

Effects support the festive atmosphere without competing with content. ULLMS must still feel like a polished university learning portal first.

## Approved effects

- **Sunrise glow:** one soft radial glow behind hero artwork; animate opacity/transform only and keep text contrast independent.
- **Flower petals:** maximum six small drifting petals inside the hero outer edges; no golden dust.
- **Leaf drift:** optionally two or three small betel-leaf silhouettes at low opacity, away from text and controls.
- **Raban, swing, koha, tug of war and food:** use the approved V4 sprite and sampled transform animations; keep the original text and cards clear.
- **Soft highlight:** one slow opacity pulse; no flashing or high-contrast strobing.

## Motion limits

Use `transform` and `opacity`; avoid animating `top`, `left`, `width` or `height`. Keep loops low-cost and restricted to the existing hero region. No sound, autoplay video, forced scrolling, cursor trails, full-screen confetti or fireworks.

## Reduced motion and lifecycle

Every animation needs a `prefers-reduced-motion: reduce` fallback. Hide floating particles and show static artwork in reduced-motion mode. Pause effects when the tab is hidden and stop any animation loop on pagehide. Prefer ULLMS's shared special-day lifecycle rather than a second independent animation runtime.
