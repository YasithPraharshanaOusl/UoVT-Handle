# Admin visual QA follow-up

Baseline: main `0cf2e23bc1b76c271dfe00875540600df5b1c81c`. The production QA reviewed 15 admin pages at 1280×900 and 390×844. This change addresses the eight reported items; live visual regression is still required.

| ID | Implementation | Retest |
|---|---|---|
| QA-01 | Support staff tabs use a two-column wrapping grid on mobile; all five remain reachable. | Open each view at 320, 390, 768 px, including keyboard navigation and history. |
| QA-02 | Student/resource filters use two columns on mobile, with full-width search. | Verify filter values, submit, pagination, clear and bulk selection. |
| QA-03 | Resource progress tracker uses two columns and keeps the status visible. | Check all four wizard steps without saving a resource. |
| QA-04 | Admin translation queue is compact on mobile; direct editor/list anchors and inline save actions. | Select a phrase, navigate back, validate a draft without modifying production content. |
| QA-05 | Known platform URLs are classified by the same detector used by the submission UI; unknown URLs retain their explicit type. | Open a Drive row with outdated YouTube metadata; confirm badge and edit form. |
| QA-06 | Lecturer, manager, translation and language-management desktop actions have intrinsic widths. | Compare desktop and mobile actions. |
| QA-07 | Site editor section buttons wrap into a compact two-column mobile navigation. | Open every section and verify unsaved-state feedback. |
| QA-08 | Admin default phrase selection prefers missing human-language text within the loaded page, then another human-language phrase. Explicit selection is preserved. | Verify technical-only pages, translated filter and Save & next. |

No schema, database, cover bytes, role permissions, global theme tokens, or shared shell changes. The UI label correction does not bulk rewrite stored resource types. Translation counts and database-level filters are unchanged; the preference applies to the loaded page, not to a global reordering of the database. The translation editor's advanced workspace remains unchanged.

The standalone mock uses demonstration text, not production content. A local Chromium launcher was present but its binary was absent; no local rendered screenshots were verified. Do not mark visual regression PASS until the deployed preview has been inspected.
