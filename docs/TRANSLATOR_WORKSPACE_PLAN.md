# Translator Workspace — Feature List and Implementation Plan

**Status:** Planning only. No application behaviour or database schema has been changed by this document.

## 1. Current implementation and the gap

The current site already has a useful Admin Translator page at `/team/admin/translator`. It supports:

- Adding a site language and enabling or disabling non-English languages.
- Viewing translation completion statistics for a selected language.
- Browsing phrases with source-text and translated-text search.
- Filtering by all, missing, or translated phrases.
- Sorting alphabetically or by update time, with pagination.
- Editing and saving an individual phrase translation.
- Deleting one phrase or bulk-deleting selected phrases.
- Preserving translations for other languages when one language is edited.

The current page is Admin-only. The permission table contains `admin.translator.manage` for the Admin role; there is no independent `translator` role, Translator account/session, assignment workflow, draft/review process, or translation revision history.

The Team portal currently advertises a Translator entry at `/translate`, but that route is an Admin-only shortcut to the existing Admin page. This is the access mismatch to fix.

## 2. Product and access principles

1. **Translator is a separate team role reporting directly to Admin.** It is not a Manager, Moderator, Support, or Lecturer role.
2. **A Translator sees only the Translator workspace.** No Admin, Manager, Moderator, Support, student, or developer navigation should leak into that workspace.
3. **Admin keeps full access.** The existing Admin Translator page and its current language/phrase management capabilities must remain available to Admin.
4. **A Translator can work only on explicitly assigned language(s) and work batches.** No access to other languages or unassigned work by changing a URL or request payload.
5. **Translator edits must not go live immediately.** They are saved as drafts and submitted for Admin review. Admin approval publishes them to the public site.
6. **Existing published translations must remain intact.** A draft, rejected submission, account suspension, or failed review must never erase a published translation.
7. **All important actions are attributable.** Record who edited, submitted, reviewed, approved, published, reassigned, or disabled work.
8. **Keep the current database abstraction and PostgreSQL/MySQL support.** Add additive migrations and do not introduce a second database or a separate Node.js process.

## 3. Proposed Translator workspace navigation

The Translator workspace should be a separate, consistent shell with its own compact sidebar/topbar.

| Workspace page | What it contains |
| --- | --- |
| Overview | Assigned languages, open tasks, drafts, submitted work, returned work, completion progress, due dates, and recent activity. |
| My tasks | Assigned translation batches, priority, language, number of phrases, deadline, status, and a clear Continue action. |
| Translation editor | English source, context, destination language, translation editor, placeholder checks, draft saving, and submission. |
| Returned for changes | Admin feedback, affected phrases, previous submission, and a resubmit action. |
| Glossary and style guide | Approved terminology, preferred wording, tone, punctuation, and language-specific instructions. |
| Activity | A personal history of edits, submissions, review decisions, and assignment changes. |
| Notifications | New assignments, approaching deadlines, returned work, and review outcomes. |
| My account | Profile details, password change, active-session/security information, and sign out. |

The first release may combine Returned work and Notifications into the Overview/My tasks pages to keep the initial navigation small.

## 4. Feature list

### A. Admin-side Translator management

Add a Translator accounts area under Admin > People.

- Create a Translator account, set a display name and username, and issue a temporary password.
- Activate, suspend, deactivate, and reset a Translator account.
- Assign one or more permitted target languages to the account.
- Assign work batches and set priority, instructions, and optional due dates.
- See each Translator's assigned, draft, submitted, approved, and returned workload.
- Reassign incomplete work when an account is suspended or unavailable.
- Keep the existing Admin Translator page for full language and phrase administration.
- Add an Admin review queue for submitted translations, with approve, request-changes, and publish actions.
- View revision history and the actor for each change.

### B. Translator dashboard and tasks

- Show only the Translator's own account, assigned languages, and assigned work.
- Show task status clearly: Not started, In progress, Submitted, Changes requested, Approved, and Published.
- Filter tasks by language, status, and due date.
- Open a task and continue from the first untranslated or returned phrase.
- Show the number of completed, pending, and returned phrases in each batch.
- Display assignment instructions and a due date where one exists.
- Prevent a Translator from opening another Translator's tasks.

### C. Translation editor

- Show the exact English source phrase and the selected target language.
- Show useful context: site section/page, where the phrase appears, and nearby text where available.
- Keep the editor focused on one phrase at a time, with Previous/Next navigation.
- Save a draft without submitting it.
- Submit a completed batch to Admin for review.
- Warn about unsaved edits before leaving or changing tasks.
- Preserve other language translations when saving one language.
- Show the published translation separately from the Translator's draft when a published version already exists.
- Provide clear save, submit, validation, and network-error feedback.

### D. Translation quality checks

Run checks before allowing submission:

- Required text cannot be blank.
- Enforce the existing maximum translation length.
- Preserve placeholders exactly, including tokens such as `{term}` and `{period}`.
- Detect missing, added, or changed template variables.
- Warn when the translation is identical to the English source; allow it where that is intentional.
- Warn about leading/trailing whitespace and accidental line breaks.
- Show the target language and source phrase clearly to reduce language mistakes.
- Keep validation messages understandable and show which phrase needs attention.

These checks are warnings or validation rules, not automatic rewriting. The system must not silently modify a Translator's wording.

### E. Review and publishing

- Admin sees submissions grouped by Translator, language, task, and submission date.
- Admin can compare the current published value with the submitted draft.
- Admin can approve a phrase or a whole batch.
- Admin can request changes with a required explanation.
- Returned work becomes visible only to the assigned Translator and Admin.
- Approval/publishing updates the public translation cache so visitors receive the new approved wording.
- Keep a revision record so Admin can inspect and restore an earlier approved value if necessary.
- Deleting a source phrase remains an Admin-only action and must not be available to Translators.

### F. Glossary and guidance

- Admin maintains language-specific glossary terms and translation guidance.
- Translators can view the glossary for their assigned languages.
- Mark glossary entries as preferred, avoid, or context-dependent.
- Show examples and notes for ambiguous academic terms.
- Keep glossary changes attributable to the Admin who made them.

### G. Notifications and activity

- Notify Translators when work is assigned or reassigned.
- Notify them when Admin requests changes or approves work.
- Show due-date reminders and overdue status.
- Show Admin when work is submitted and waiting for review.
- Record security-sensitive events such as sign-in, password change, account suspension, and repeated failed sign-ins.
- Reuse the platform's established notification/audit patterns where suitable instead of creating a parallel messaging system.

### H. Optional later improvements

These are not required for the first working release:

- CSV export/import for a Translator's own assigned work, with validation and draft-only import.
- Keyboard shortcuts and faster phrase-to-phrase navigation.
- Bulk draft submission for a completed batch.
- Translation memory suggestions from previously approved phrases.
- Optional machine-translation suggestions, only as clearly labelled suggestions that always require human editing/review.
- More detailed productivity and language-completion reports for Admin.

## 5. Role and permission model

Add `translator` as a distinct role in the central role registry.

Suggested Translator capabilities:

- `translator.workspace.view`
- `translator.tasks.view`
- `translator.drafts.edit`
- `translator.tasks.submit`
- `translator.glossary.view`
- `translator.account.manage` (own password/profile only)

Admin retains `admin.translator.manage` and receives narrowly scoped account/assignment/review capabilities as implementation requires, for example:

- `admin.translators.manage`
- `admin.translator.assign`
- `admin.translator.review`
- `admin.translator.publish`

Every page, route, and data-store method must enforce the same ownership and language scope. Hiding a navigation link is not an access-control check. A Translator must not be able to perform Admin actions by posting directly to an endpoint.

## 6. Routes and access behaviour

Proposed route structure:

- `/translator/login` — Translator sign-in.
- `/translator` — Translator overview.
- `/translator/tasks` — assigned tasks.
- `/translator/tasks/:id` — assigned task editor.
- `/translator/glossary` — read-only glossary for assigned languages.
- `/translator/activity` — own activity.
- `/translator/account` — own account and password.

Keep these Admin routes:

- `/team/admin/translator` — existing full Admin Translator panel.
- Add an Admin Translator accounts page under `/team/admin/...`.
- Add an Admin review queue under `/team/admin/...`.

Entry behaviour:

- A Translator opening `/translate` should reach the Translator workspace (or its login page).
- An authenticated Admin opening `/translate` should continue to reach the full Admin Translator panel.
- Direct access to `/team/admin/translator` remains Admin-only.
- A logged-out user must not see translation data.

The route dispatcher must check real authenticated sessions; it must not infer the role from a query parameter or a form field.

## 7. Data and implementation architecture

Keep `portal_translations` as the source phrase and published translation store used by the public site.

Add a separate draft/review layer. The implementation should support, at minimum:

- Translator accounts and independent secure sessions.
- Language assignments and translation work batches.
- Phrase membership within each batch.
- Draft translations that do not overwrite published translations.
- Submission/review decisions and Admin feedback.
- Revision history for draft and published changes.
- Glossary entries and guidance notes.
- Activity/audit events.

Before selecting exact columns, inspect the existing platform schema and database adapter conventions. Use additive, versioned PostgreSQL and MySQL migrations. Keep foreign keys/indexes and account/language/task ownership checks consistent across both database engines.

Use the existing security conventions: password hashing, separate session type/cookie, CSRF protection, rate limiting, no-store responses for staff pages, and audit events. Never place plaintext passwords or credentials in plan files, logs, or task records.

## 8. Delivery plan

### Phase 0 — Confirm scope and protect existing behaviour

- Treat the existing Admin Translator page as the baseline.
- Inventory translation APIs, cache invalidation, phrase collection, and both database schemas.
- Define the draft-to-review-to-publish state transitions.
- Add tests that prove current Admin editing and public translation behaviour still work.

**Exit condition:** Admin can still manage languages and translations exactly as before; no published translation is lost.

### Phase 1 — Translator identity and access

- Add the Translator role and permission definitions.
- Add Admin account creation, activation/suspension, password reset, and language assignment.
- Add separate Translator authentication/session handling.
- Add the Translator workspace shell, login, overview, and account page.
- Correct `/translate` routing while retaining Admin access.

**Exit condition:** A Translator can sign in and sees only the Translator workspace; Admin still reaches the full Admin panel.

### Phase 2 — Work assignment and draft editor

- Add work batches and phrase assignments.
- Add the My tasks page and task filters.
- Add phrase editor with context, previous/next navigation, draft saving, and unsaved-change protection.
- Add placeholder and text validation.
- Enforce language and task ownership in every read/write operation.

**Exit condition:** A Translator can edit only assigned phrases in assigned languages, and those edits remain unpublished drafts.

### Phase 3 — Admin review and publishing

- Add the Admin review queue and draft/published comparison.
- Add approve, request-changes, and feedback actions.
- Publish only approved translations to the existing public translation store.
- Invalidate the public translation cache after publishing.
- Add revision history and safe restoration.

**Exit condition:** Submitted work cannot change public wording until Admin approval; approved wording reaches the public site.

### Phase 4 — Glossary, notifications, and reporting

- Add glossary and language guidance management.
- Add assignment/review notifications and activity screens.
- Add Admin workload and translation progress summaries.
- Add optional CSV workflow only after the core workflow is stable.

**Exit condition:** Translators can follow consistent language guidance and both sides can track work without leaving their workspaces.

### Phase 5 — Hardening and release

- Add role-boundary, cross-account, CSRF, session, cache, and migration tests.
- Test PostgreSQL and MySQL migrations independently.
- Test legacy Admin workflow and student-visible translation behaviour.
- Check accessibility, keyboard navigation, responsive layouts, and empty/error states.
- Run `npm run check` and `npm run audit`; perform a real browser end-to-end check before calling the release complete.

**Exit condition:** All automated checks pass and the critical Translator/Admin workflows pass real browser and database tests.

## 9. Acceptance checklist

- [ ] Translator appears as a separate role and can sign in independently.
- [ ] Translator sees no Admin/Manager/Moderator/Support/Developer navigation.
- [ ] Translator can view only assigned languages, batches, and phrases.
- [ ] Translator can save drafts and submit work.
- [ ] Placeholder validation catches changed or missing tokens.
- [ ] Translator cannot add/delete source phrases, enable languages, publish, or approve work.
- [ ] Admin can create/manage Translator accounts and assign languages/work.
- [ ] Admin can access the existing full Translator panel.
- [ ] Admin can review, request changes, approve, and publish translations.
- [ ] Drafts never overwrite currently published translations.
- [ ] Revision history and audit events identify the actor.
- [ ] Public site uses only approved/published translations.
- [ ] PostgreSQL and MySQL installs/upgrades both work.
- [ ] Existing translation tests and all platform checks pass.

## 10. Recommended first release

Build Phases 0–3 first. That delivers the essential distinction: **Admin manages the translation system; Translators complete assigned translation work; Admin reviews and publishes it.** Glossary, notifications, reports, CSV, and translation-memory enhancements can follow without blocking the first usable Translator workspace.
