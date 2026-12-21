# Installation and integration guide

The ZIP is a standalone design reference and source of original local artwork. ULLMS integration must remain additive.

1. Copy only selected SVGs into `public/images/special-days/avurudu-2027/`.
2. Reuse the existing Avurudu loader, banner, event catalogue, theme tokens and effect pause control.
3. Position artwork inside existing containers with absolute, non-flow CSS. Do not copy the kit's standalone header, navigation, hero grid, cards, feature sections or footer.
4. Do not import the ZIP's `new-year-theme-tokens.css` into ULLMS. It is for the standalone kit; ULLMS uses its active `--t-*` tokens.
5. Keep the public calendar date-driven. Admin live preview must use a protected read-only endpoint and must not save schedule settings.
6. Use local assets only and retain the artwork credits.

## Safety checklist

- [ ] Routes, navigation and permissions are unchanged.
- [ ] Existing forms, validation, API calls and page state are unchanged.
- [ ] Decorative layers do not block input or enter document flow.
- [ ] No remote assets or animation libraries are required.
- [ ] Mobile has no horizontal overflow.
- [ ] Reduced motion disables non-essential animation.
- [ ] The effect can be removed without affecting application behavior.
