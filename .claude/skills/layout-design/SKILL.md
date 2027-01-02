---
name: layout-design
description: Plan, structure, and implement page layouts, workspace shells, dashboards, management screens, forms, tables, drawers, and responsive navigation for ULLMS. Use whenever a task changes page structure, content hierarchy, alignment, spacing, sizing, navigation placement, or responsive layout.
---

# ULLMS Layout Design Skill

Use this skill whenever a page's structure or spatial arrangement is being created, redesigned, or reviewed. This skill defines **where things go, how they relate, how much space they receive, and how the layout adapts**. It is separate from colour/theme decisions and component visual styling.

## 1. Inspect the real page before proposing a layout

Before editing:

1. Read the current route/page implementation, shared workspace shell, related CSS, and JavaScript that controls navigation or interactions.
2. Inspect the closest neighbouring pages in the same workspace. Identify what is shared (topbar, sidebar, page frame, page heading, toolbar, table, drawer) and what belongs only to this page.
3. Identify the user, their main task, the order of tasks, the most important information, and the actions that must remain visible.
4. Check actual content and realistic data lengths. Do not design only for short sample labels or empty tables.
5. If a screenshot is supplied, treat it as evidence of the current UI and identify visible alignment, spacing, clipping, density, hierarchy, and responsive issues. Do not assume unseen behavior from a screenshot.
6. Preserve existing routes, business logic, authorization, forms, request payloads, and interactions unless the user explicitly asks to change them.

Do not replace a working page with a generic dashboard template. Do not create a new shell when the workspace already has one.

## 2. Define the page frame first

Before styling individual controls, define:

- **Workspace shell:** topbar, sidebar, optional secondary navigation, and main content region.
- **Header offsets:** fixed/sticky header height and the exact content offset below it.
- **Content width:** choose a readable maximum width based on the task; use the available width for dense operational tables when necessary.
- **Gutters:** consistent horizontal padding at desktop, tablet, and mobile sizes.
- **Vertical rhythm:** a deliberate spacing scale; align page title, description, toolbar, sections, and footer.
- **Grid:** decide columns, proportions, alignment, and minimum widths before adding cards.
- **Scroll ownership:** specify which region scrolls (document, main content, table container, or drawer). Avoid competing nested scroll areas.

Keep the content aligned to one clear grid. Page headings, filters, tables, forms, and section edges should share alignment lines unless there is a deliberate reason not to.

## 3. Layout hierarchy and composition

Use this priority order:

1. Page identity: title and short explanation.
2. Primary task or key status that users need immediately.
3. Main working content: table, queue, form, detail view, or workflow.
4. Secondary information and supporting actions.
5. Destructive or infrequent actions, placed away from routine controls.

A useful page structure might be:

```text
Workspace shell
├── Fixed topbar
├── Sidebar navigation
└── Main content
    ├── Page heading + description
    ├── Primary action / compact summary (only if useful)
    ├── Toolbar (search, filters, view controls)
    ├── Main working area
    │   ├── Table / list / form
    │   └── Optional contextual details
    └── Supporting content
```

This is a planning guide, not a mandatory template. Do not force every page to contain all these regions.

- Use cards only when a meaningful group needs a distinct surface. Do not put every field, metric, or section into a card.
- Prefer one strong primary content region over a grid of unrelated boxes.
- Avoid large empty gaps, arbitrary columns, over-wide forms, and tiny cramped controls.
- Keep labels close to the fields they describe.
- Place helper text next to the relevant control.
- Align action buttons consistently and keep primary actions easy to locate.
- Use compact density for operational interfaces without sacrificing readability.

## 4. Workspace shell and navigation

ULLMS has separate Admin, Management, Moderator, Support, and user-facing areas. Keep their shells and responsibilities separate.

- Do not move Admin-only tools into Management or Moderator pages.
- Do not remove existing navigation entries while redesigning a page.
- Keep global workspace navigation in the shared shell; keep page-specific navigation inside the page.
- Make the active route clear and consistent.
- A fixed topbar must have a predictable stacking layer and an opaque/readable surface. Main content must never scroll over it.
- A fixed sidebar must start below the topbar and end at the viewport bottom.
- On small screens, collapse the sidebar into a controlled drawer with a backdrop. Support Escape, close button, backdrop click, keyboard focus, and an accurate `aria-expanded` state.
- Do not let a drawer cover its own close control or appear behind the topbar.
- Keep the page usable when the sidebar is collapsed or unavailable.

## 4.1 Resource Studio shared navigation contract

For all Resource Studio routes, use one reusable server-rendered workspace shell, one shared navigation configuration and shared CSS/JS behavior. Use the Add Resource redesign from PR #124 and the original Studio shell as references; retain existing routes, permissions and working controls.

- Use a compact 52px desktop topbar as the baseline at 100% browser zoom and 100% OS display scaling. The previous arithmetic-mean height was temporary and is retired. Use a single scoped CSS custom property for header height and dependent offsets. Do not enlarge the default layout to compensate for higher display scaling.
- Combine the original sidebar's functional navigation with the redesigned sidebar's compact visual hierarchy, consistent icons, grouping, active route, hover/focus states and collapse behavior. Keep existing destinations and permission filtering.
- Apply the same shell to Overview, Library, Add resource, Bulk import, Covers, Reports, Analytics, Organisation, Document categories and Academic access, plus future Studio pages. Keep page-specific toolbars and content separate.
- Preserve working breadcrumb, search, theme, notification, profile and help controls where supported; do not introduce nonfunctional controls.
- Centralize sidebar widths, header height, gutters, breakpoints, stacking and scroll ownership. Avoid per-page shell overrides or duplicate navigation markup.
- Support light/dark themes, keyboard navigation, mobile drawer behavior and long translated labels. Verify expanded/collapsed sidebar and drawer offsets without layout shifts.
- Scope this contract to Resource Studio only. Student/user-facing layouts and other staff workspaces retain their own independent shells, dimensions, navigation and theme behavior. Do not apply Studio CSS globally or change public/student navigation as a side effect.
- Before marking implementation complete, compare every Studio page at desktop, tablet and mobile widths, verify actual navigation and permissions, and run repository checks. A skill update alone does not implement or verify the runtime shell.

## 5. Forms and account-creation layouts

For forms such as staff, representative, or moderator creation:

- Group fields by the user's mental model and workflow, not by arbitrary equal-sized columns.
- Use a single column for narrow forms and related field groups. Use two columns only when the fields are short, independent, and the viewport can support them comfortably.
- Keep labels above controls unless a deliberate compact pattern is demonstrably clearer.
- Make input widths consistent within a group. Avoid controls that shrink to browser-default intrinsic widths.
- Keep help text under the relevant field and validation errors adjacent to the field.
- Place the primary submit action at the end of the form, aligned consistently.
- For multi-step or multi-section forms, show clear section headings and progress only when it helps.
- Use checkboxes or selectable cards for multi-selection when users need to see all available choices. Do not rely on Ctrl/Cmd-select in a native multi-select as the only discoverable method.
- On mobile, stack columns and preserve field order. Never force horizontal scrolling to complete a form.

## 6. Tables, lists, and operational data

- Choose column widths based on content priority; allow names and descriptions to wrap or truncate intentionally.
- Keep status, date, and numeric columns visually scannable.
- Keep row actions in a predictable location. Avoid a large cluster of equally prominent buttons.
- Use sticky table headers only when the table has a clear independent scroll container and the header stacking context is correct.
- If a row menu opens near a viewport edge, keep it within the visible area.
- On small screens, use a purposeful responsive table, horizontal scroll with a visible affordance, or a compact row/card representation. Do not simply shrink text until it fits.
- Search, filters, pagination, and bulk actions belong together in a toolbar when they operate on the same dataset.
- Do not add filters, sorting, pagination, counts, or bulk actions unless supported by the actual implementation.

## 7. Drawers, dialogs, and sticky regions

- A drawer should be anchored to the viewport edge it belongs to, not to a clipped content ancestor.
- Define its width, maximum width, top/bottom offsets, overlay, and scroll region.
- The drawer header and footer may be sticky; the body should own the scroll. Content must not pass over or through the header/footer.
- Ensure z-index ordering is deliberate: topbar, backdrop, drawer, modal, toast. Reuse existing project layer tokens where available.
- Prevent body scroll behind modal dialogs when appropriate.
- Keep destructive confirmation actions visually and spatially distinct from safe actions.
- At mobile widths, drawers should use an appropriate full-width or near-full-width layout.

## 8. Responsive layout rules

Define actual behavior at representative widths rather than adding random media queries.

- **Wide desktop:** use available space without stretching text-heavy content excessively; keep dense data aligned.
- **Laptop/desktop:** preserve a stable sidebar and readable content width; avoid form columns becoming too narrow.
- **Tablet:** reduce gutters, collapse secondary columns, and allow toolbars to wrap.
- **Mobile:** stack forms, simplify navigation, wrap action groups, preserve primary actions, and avoid horizontal overflow.
- Use CSS Grid/Flexbox with `minmax(0, 1fr)`, `min-width: 0`, and appropriate overflow rules to prevent flex/grid children from forcing page width.
- Test long names, long email addresses, translated text, empty data, and validation messages.

Do not treat one screenshot size as proof of responsive quality.

## 9. Implementation rules

- Prefer existing layout utilities and shared components.
- Scope new page rules to the correct workspace root or page class.
- Avoid broad selectors such as global `header`, `aside`, `section`, `form`, or `button` rules when they could affect other workspaces.
- Avoid duplicated overrides and excessive `!important`.
- Use existing spacing and radius tokens where applicable.
- Do not use layout changes as a reason to change colours, authentication, permissions, APIs, or database behavior.
- Preserve semantic HTML and accessible reading order.
- Ensure visual order does not contradict DOM/keyboard order.

## 10. Required layout review

Before finishing, inspect:

- [ ] Page title, description, and primary action are aligned.
- [ ] Content uses a consistent grid and sensible maximum width.
- [ ] No awkward empty space or cramped columns.
- [ ] Topbar and sidebar remain fixed/sticky correctly.
- [ ] Main content never slides behind the header.
- [ ] Drawer header/body/footer layering and scrolling work.
- [ ] Forms have consistent field widths and clear grouping.
- [ ] Tables remain usable with realistic long content.
- [ ] No accidental horizontal page overflow.
- [ ] Desktop, tablet, and mobile layouts have been inspected.
- [ ] Keyboard and focus order remain logical.
- [ ] Existing workspace boundaries and interactions remain intact.

If browser screenshots or interaction testing are unavailable, explicitly report layout verification as pending.
