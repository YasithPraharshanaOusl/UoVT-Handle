# ULLMS — UI/UX Design Standards

**Status:** Project-wide frontend design guidance  
**Applies to:** Student-facing pages, support tools, staff and representative workflows, Admin Workspace, Management Workspace, and shared interface components.

This document complements `.claude/skills/frontend-design/SKILL.md`. Follow both when designing or changing frontend interfaces. For authentication screens, also follow `.claude/skills/authentication-ui/SKILL.md`; for birthday and calendar-driven celebration effects, follow `.claude/skills/special-day-effects/SKILL.md`; and when a UI change adds or modifies a JSON API, follow `.claude/skills/api-development/SKILL.md`.

## 1. Product experience goals

Every interface should be:

- **Professional:** credible for a university platform and suitable for repeated daily use.
- **Clear:** users can understand where they are, what they can do, and what happened.
- **Efficient:** common tasks require minimal navigation and unnecessary steps are removed.
- **Manageable:** dense operational information remains scannable as the number of users and records grows.
- **Consistent:** shared patterns behave and look alike across the same workspace.
- **Responsive:** complete workflows remain usable on desktop, tablet, and mobile.
- **Accessible:** keyboard, screen-reader, contrast, focus, and touch requirements are considered.

Do not equate “modern” with adding gradients, glass effects, animations, or cards everywhere. Modernity comes from strong hierarchy, thoughtful spacing, clear interaction, and a coherent visual identity.

## 2. Design before coding

For a substantial page or workflow, first record:

1. User type and the task they are trying to complete.
2. The key information and actions, in priority order.
3. A visual direction and a 4–6 color palette with HEX values and roles.
4. Typography roles and language/script requirements.
5. A layout sketch or clear description of alignment and responsive behavior.
6. The empty, loading, success, error, disabled, and permission states that apply.

Use the existing design tokens as the source of truth where possible. A page-level design plan should not create an unrelated theme.

## 3. Color and theme

- Prefer existing CSS custom properties and theme tokens over hard-coded colors.
- Keep text, surfaces, borders, and accents distinct enough to establish hierarchy.
- Use accent colors consistently for interactive and selected states.
- Use semantic colors for success, warning, danger, and information; do not rely on color alone to explain a state.
- Check contrast in every supported theme.
- Avoid introducing a new global palette for a page-specific redesign.
- If a new token is necessary, define it at the correct shared scope and document its purpose.

For a new visual direction, define a small palette (normally 4–6 colors) before writing CSS. HEX values are a planning aid; map them to project tokens when implementing.

## 4. Typography and content

- Establish clear roles for page title, section title, body, form label, helper text, metadata, and numeric values.
- Use readable line lengths and comfortable line heights.
- Avoid excessive font weights, tiny metadata, and all-caps labels used as decoration.
- Use plain, action-oriented language. Prefer “Approve request” over vague labels such as “Proceed”.
- Keep terminology consistent across navigation, headings, buttons, dialogs, and notifications.
- Write useful empty and error states that explain the situation and the next step.
- Ensure Sinhala and English text both render correctly. Check font fallback, line wrapping, mixed-script alignment, and control heights.

## 5. Layout and component patterns

- Establish a consistent page frame, content width, gutter, and vertical rhythm within each workspace.
- Align page headings, toolbars, filters, tables, and content sections to a clear grid.
- Use cards only when they communicate a meaningful grouping or surface boundary.
- Do not put every section or data point into a separate card.
- Keep forms logically grouped, labels visible, and validation close to the relevant field.
- Keep destructive actions visually distinct and separated from routine actions.
- Use consistent icon sizing and stroke/fill treatment. Do not use arbitrary Unicode glyphs as icons.
- Tables must remain readable with realistic data volume. Consider overflow, sticky headers, row actions, and responsive alternatives.
- Avoid layout shifts, overlapping fixed/sticky elements, and content appearing behind headers or drawers.

## 6. Workspace boundaries

The project contains separate workspaces with different responsibilities. Preserve those boundaries.

- **Admin Workspace:** retain its existing administrative responsibilities and navigation. Do not remove existing Admin functions as part of a Management redesign.
- **Management Workspace:** keep it a separate operational workspace for its approved staff and representative responsibilities. Do not place Admin-only or Developer-only controls here.
- **Student and other user-facing areas:** use language and navigation appropriate to their audiences.

When styling a workspace, scope CSS to that workspace's root element or component. Do not unintentionally restyle another workspace that happens to load shared legacy stylesheets.

Do not combine separate workspaces into one page or reuse a shell in a way that blurs authorization and responsibility boundaries.

## 7. Navigation and interaction

- Make the current location obvious.
- Use predictable navigation labels and active states.
- Ensure mobile navigation can be opened and closed by keyboard and touch.
- When a drawer or dialog opens, manage focus appropriately; when it closes, return focus to its trigger where appropriate.
- Support Escape to close dismissible overlays when consistent with the interaction.
- Give users immediate, understandable feedback after actions.
- Prevent duplicate submissions where relevant and show loading/disabled states.
- Keep confirmation dialogs concise and specific.
- Do not claim an action succeeded unless the application confirms success.

## 8. Responsive and accessible implementation

- Test representative desktop, tablet, and mobile widths.
- Prevent accidental horizontal scrolling and clipped actions.
- Keep controls usable with touch and keyboard.
- Use semantic landmarks and heading structure.
- Provide visible focus indicators.
- Associate labels, hints, and errors with form controls.
- Maintain adequate contrast and do not use color as the only status signal.
- Respect reduced-motion preferences.
- Make sure responsive changes do not hide important information or permissions.

## 9. Technical safeguards

Unless explicitly requested, a UI/UX task must not change:

- Authentication or session behavior.
- Authorization, roles, or permission checks.
- Database schema, queries, or data ownership.
- API contracts, request payloads, or response semantics.
- Existing routes and business workflows.

Before editing, inspect the existing implementation and identify the correct shared components and styles. Avoid broad selectors, duplicated overrides, and unnecessary dependencies. Keep page-specific CSS scoped and maintainable.

After editing, test the affected routes and important interactions. Run relevant project checks. Report actual results, including any check that could not be run.

## 10. Visual QA checklist

- [ ] Page hierarchy is clear at first glance.
- [ ] Primary action is easy to find.
- [ ] Spacing, alignment, typography, and component styles are consistent.
- [ ] No unnecessary cards, gradients, shadows, or decorative labels.
- [ ] Empty, loading, error, success, and disabled states are handled where relevant.
- [ ] No clipping, overlap, or unintended horizontal overflow.
- [ ] Desktop, tablet, and mobile layouts have been inspected.
- [ ] Keyboard navigation and visible focus work.
- [ ] Contrast and accessible names are adequate.
- [ ] Existing routes, permissions, and workflows remain intact.
- [ ] Relevant automated checks have been run and results recorded.

If browser screenshots or visual inspection are unavailable, explicitly mark visual QA as pending rather than claiming it passed.
