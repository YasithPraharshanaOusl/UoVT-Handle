---
name: frontend-design
description: Design and implement distinctive, production-quality frontend interfaces with intentional visual direction, strong usability, responsive behavior, and accessible interactions. Use for UI/UX design, page redesigns, component styling, layout refinement, and frontend visual reviews.
---

# Frontend Design Skill

Use this skill whenever designing, implementing, or reviewing a frontend interface. The goal is a distinctive, coherent product experience—not a generic template assembled from familiar SaaS patterns.\n\nFor ULLMS repository work, also load the specialist skill that matches the task: use `layout-design` for page structure, grids, workspace shells, forms, tables, drawers, and responsive behavior; use `theme-design` for palettes, light/dark/tone themes, theme tokens, and theme-aware states; use `authentication-ui` for login, sign-up, forgot-password, reset-password, and verification screens; use `special-day-effects` for birthday and calendar-based celebration effects; use `api-development` whenever the UI task adds or changes a JSON API or browser-to-server data flow; and use `database-development` whenever the UI task requires relational tables, queries, schema migrations, or changes to database-backed data. Use multiple specialist skills when a task crosses those areas. These skills complement this skill; they do not replace it.

## 1. Understand before designing

Before changing code:

1. Inspect the existing page, shared shell, components, stylesheets, theme tokens, routes, and interaction behavior.
2. Identify the page's real users, their primary tasks, the information they need, and the actions they must complete.
3. Understand the existing product language and neighboring screens. The new page should feel like part of the same product without blindly copying their layout.
4. Identify technical constraints: existing framework, CSS conventions, responsive breakpoints, accessibility requirements, and reusable components.
5. Preserve established business logic, permissions, authentication, API contracts, data handling, and routes unless the request explicitly includes those changes.

Do not invent product capabilities, data, metrics, user roles, or workflows to make a screen look complete.

## 2. Plan a visual direction

Make a short design plan before implementation:

- **Visual concept:** Describe the intended character in concrete terms (for example, calm university operations interface, editorial learning portal, or focused technical dashboard).
- **Palette:** Define 4–6 purposeful colors with HEX values and roles: page background, primary surface, text, muted text, accent, and status/feedback. Prefer existing project theme tokens where available; do not introduce a competing palette without a reason.
- **Typography:** Choose deliberate type roles for page titles, section headings, body text, labels, metadata, and numbers. Use an appropriate font already available in the project or load a suitable font only when the project supports it. Ensure Sinhala and other required scripts render well.
- **Layout:** Describe the content hierarchy, alignment, widths, spacing rhythm, navigation behavior, and responsive transformation. A small ASCII wireframe can clarify complex screens.
- **Interaction:** Identify the primary action, secondary actions, destructive actions, loading states, empty states, validation, and feedback.
- **Principles:** State 3–5 principles that guide trade-offs, such as clarity before density, visible hierarchy, predictable controls, and restrained emphasis.

Do not start by choosing random cards, gradients, shadows, and icons. Every visual decision should support the task and product identity.

## 3. Create a distinctive but disciplined interface

- Give the page one memorable design feature or strong focal point; keep the rest calm and purposeful.
- Build hierarchy through typography, spacing, alignment, grouping, and contrast before adding decoration.
- Use a consistent spacing scale, border treatment, radius system, icon style, and component behavior.
- Use color to communicate hierarchy and state, not as decoration. Reserve strong colors for meaningful emphasis and status.
- Prefer simple surfaces and clear section boundaries over wrapping every element in a card.
- Avoid generic dashboard kits, repetitive card grids, unnecessary gradients, excessive shadows, decorative blobs, and ornamental borders.
- Avoid repeated eyebrow labels, gratuitous all-caps labels, and tiny low-contrast metadata.
- Avoid using emoji or arbitrary text glyphs as interface icons. Prefer the project's icon library or consistent, accessible inline SVGs.
- Do not use a default font stack without considering the product's tone, readability, and language coverage.
- Do not add visual elements that imply a feature or action the product does not support.

## 4. Design for real workflows

- Put the most important task and information where users can find them quickly.
- Use clear, specific action labels. Keep terminology consistent across pages.
- Distinguish primary, secondary, tertiary, and destructive actions.
- Keep related controls together and separate unrelated responsibilities.
- Make tables readable and manageable at the actual expected data volume. Provide useful filtering, sorting, pagination, and responsive behavior only where supported by the existing functionality.
- Design meaningful empty, loading, success, warning, error, and permission-denied states.
- Explain what happened and what the user can do next when an action fails.
- Confirm destructive or irreversible actions appropriately; never make destructive actions look like routine navigation.
- Avoid unnecessary steps, repeated confirmation, hidden critical actions, and confusing modal chains.

## 5. Responsive behavior

Design for narrow screens from the start, not as a last-minute CSS patch.

- Define how navigation, page headers, toolbars, forms, tables, dialogs, and action groups adapt.
- Prevent horizontal overflow, clipped controls, overlapping sticky elements, and content hidden behind fixed headers.
- Use sensible content widths and fluid gutters.
- On mobile, prioritize task completion and readable content over preserving desktop density.
- Test at representative desktop, tablet, and mobile widths.
- Respect reduced-motion preferences and avoid motion that delays or obstructs work.

## 6. Accessibility and interaction quality

- Use semantic HTML and correct heading order.
- Ensure every interactive control has an accessible name and a visible keyboard focus state.
- Support keyboard navigation and predictable focus movement, including when dialogs or drawers open and close.
- Associate form labels, validation messages, and help text with their controls.
- Do not communicate status by color alone.
- Maintain sufficient text and control contrast.
- Use appropriate ARIA only when native semantics are insufficient; avoid redundant or incorrect ARIA.
- Make touch targets comfortable on mobile.
- Respect `prefers-reduced-motion`.
- Ensure hover-only information is also available to keyboard and touch users.

## 7. Implementation discipline

- Inspect existing CSS before adding rules. Avoid specificity wars, broad selectors, and accidental changes to unrelated workspaces.
- Scope page-specific styles to a clear root or component boundary.
- Reuse existing tokens and components when they are appropriate; improve them centrally when the same issue appears across multiple pages.
- Avoid duplicated CSS, unnecessary dependencies, and fragile DOM assumptions.
- Keep markup semantic and maintainable.
- Do not change backend behavior as a side effect of visual work.
- Preserve existing functionality and test important actions after styling.
- Prefer small, coherent changes over large rewrites without a demonstrated need.

## 8. Review and iterate

Before declaring the work complete:

1. Review the page against the original user task and primary workflow.
2. Compare the result with neighboring screens for consistency and clear workspace boundaries.
3. Inspect screenshots at desktop, tablet, and mobile sizes when browser access is available.
4. Check alignment, spacing, typography, contrast, overflow, sticky layers, focus states, and interaction feedback.
5. Test important controls and keyboard interactions.
6. Run the repository's relevant checks and report exactly what passed, failed, or could not be run.
7. If screenshots or browser inspection are unavailable, state that visual verification remains outstanding. Never claim a visual review was completed when it was not.

## 9. Final quality check

Ask:

- Does the design clearly fit this product and its users?
- Is the main task immediately understandable?
- Is there a clear visual hierarchy without unnecessary decoration?
- Are the labels, actions, and states understandable?
- Does the page remain usable on small screens?
- Can keyboard and assistive-technology users operate it?
- Have existing behaviors and unrelated workspaces been preserved?
- Have actual screenshots and checks been reviewed, or are remaining limitations clearly disclosed?

Revise any generic, confusing, inaccessible, or visually inconsistent parts before finishing.
