---
name: studio-layouts
description: Use when designing or rebuilding ULLMS Resource Studio or admin page layouts, including lists, forms, dashboards, drawers, wizards and management screens.
---

# Studio layouts

Pick one blueprint, fill it with real content, then measure it. Read the layout-design and theme-design skills first. The Resource Studio shared navigation contract governs shared dimensions. Do not change student/user or other workspace shells as a side effect.

## Before designing
- Read real routes, CSS, JS, field names, permissions and behavior.
- Identify the main task, required fields or columns, and primary action.
- Preserve existing search, theme, notifications, profile, guide and collapse controls.

## Height budget
Design first at 100% browser zoom and 100% OS display scaling: 1920 × 1080 and 1366 × 768 desktop screens (actual CSS viewport excludes browser chrome), then 900 × 700 and 390 × 760. Treat 150% scaling as an accessibility/responsive regression check, not the design baseline. Do not enlarge default typography, controls or spacing to compensate for scaling.
- Topbar plus page header: target at most 110px. Use a compact 52px desktop topbar.
- Main task starts within 120px where feasible. Aim for six visible list rows and short forms without scrolling.
- Avoid heroes, long subtitle paragraphs and oversized summary cards.
- Aim for 32px sidebar rows and compact group labels; allow scrolling when necessary to preserve access to every item.

## Sizes
| Part | Size |
|---|---|
| Sidebar | 13.5–16rem; collapsed 4.15rem |
| Gutter / card padding | 1–1.25rem / 1rem |
| Region / field gap | 1rem / .75rem |
| Controls | 2.25–2.5rem desktop; 2.75rem touch |
| Table row / thumbnail | 3.25rem / 3.5 × 2.25rem |
| Body / title | .875–.95rem / 1.15–1.35rem |
| Radius | .6rem controls; .75rem cards |

Use existing --t-* theme tokens, including background, surface, border, text, muted, soft, accent, on-accent and status pairs. Verify token availability.

## Blueprints
### A. Data list — Library, Covers, Reports, users
Title/count and primary action; status tabs; search/filter/sort; compact table; pagination. Suggested grid: 2rem minmax(0,1fr) 10rem 7rem 7.5rem, adapted to actual columns. Tabs scroll horizontally. Bulk actions replace toolbar only during selection. On phones wrap toolbar and place row actions on a second line; never hide actions.

### B. Form + preview — Add/edit resource, announcement
Fields and access summary on left; sticky preview, cover and visibility on right. Suggested grid: minmax(0,1fr) clamp(16rem,28vw,22rem). Link, title and description span both field columns; short fields share rows. Mark required fields and explain missing requirements near submit. Show title once in preview. Below 1000px stack columns; on phones use bottom actions with sufficient content padding.

### C. Dashboard — Overview, Analytics
One compact row of at most four KPIs, main chart/table and attention panel (2fr/1fr). Attention rows have actions where supported. Stack below 1000px.

### D. Drawer — Row details, cover, quick edit
Fixed right edge; suggested width min(28rem,100%), grid rows auto minmax(0,1fr) auto. Only body scrolls. Choices may use three thumbnail columns with selected ring and labels. Escape, backdrop and close control; trap focus and restore to opener. Respect unsaved-change safeguards. Keep user on list.

### E. Steps — Bulk import, multi-step flows
Title, Back/Continue, progress steps, counts and row results with reasons. Final button describes effect (e.g. Import 18 valid rows). Phone actions in bottom bar.

### F. Tree/list + editor — Organisation, Categories, Access
Title and Add action; tree/list around 16rem and editor with Cancel/Save. Keep selection highlighted. On phones stack or use list then editor with Back.

## Every page
- Loading, empty with next action, error with retry, success states where applicable.
- One primary action; separate destructive actions with confirmation.
- Icon-only buttons have aria-label and unclipped tooltip.
- Use min-width:0 and minmax(0,1fr); test long titles and Sinhala.
- Scope CSS under .rs-studio-shell or appropriate page root. Preserve shared shell and avoid raw hex.

## Verification
Render at 100% zoom using desktop viewports 1920×950 and 1366×650, then 900×700 and 390×760. Also check higher zoom/scaling for clipping and reachability without changing baseline dimensions. Check document.documentElement.scrollWidth - innerWidth equals zero, primary action is visible or reachable, and sidebar items remain reachable. Inspect screenshots for clipping, alignment and wasted space. Run npm test and npm run check, plus applicable repository checks. Report unverified layouts explicitly.
