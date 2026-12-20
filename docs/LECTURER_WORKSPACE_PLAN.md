# Lecturer Workspace — Product and Technical Plan

Status: planned; implementation is phased.
Primary route: `/lecturer`.
Audience: approved academic lecturers assigned to one or more university departments / degree courses.

## Product goal

Give lecturers a dedicated academic workspace that is more capable than a department representative workspace. Lecturers should be able to organise teaching material, share it through the existing student Resources library, communicate with their assigned students, and manage teaching activities without turning the Resources library into a long list of individual URLs.

The first priority is the Link Set workflow:

1. A lecturer creates one Link Set for a subject, semester and audience.
2. They add multiple labelled links to that set and arrange them in the correct order.
3. The system creates one stable, internal share URL for the set.
4. The lecturer submits that one URL to the existing Resources review flow as one resource.
5. Once approved and active, students see one resource entry. Opening it displays the complete Link Set and its individual links.
6. The collection page must use the same department / degree-course / semester audience restrictions as the parent resource. A guessed URL must not bypass resource visibility.

A set is a collection page, not a bulk operation that creates many separate Resources entries.

## Benefits catalogue

### Core academic workspace
- Lecturer profile with display name, contact details, department and academic affiliation.
- Admin-assigned access to universities, faculties, departments, degree courses, subjects and study periods.
- Dashboard showing assigned courses, published sets, draft sets, review status, student activity and upcoming work.
- Course / subject overview with course-specific navigation.
- Personal notifications, recent activity and a searchable workspace history.

### Link Set Builder — first release
- Create, edit, duplicate, preview and archive Link Sets.
- Each set has a title, short description, subject, category, study period / semester, batch and target audience.
- Each set contains 1–50 items with a label, optional description, HTTPS URL, link type and display order.
- Support common teaching destinations such as lecture recordings, PDFs, slides, Google Drive files, code examples, reference reading, practical work and practice questions.
- Add, remove and reorder items without creating separate Resources rows.
- Save unfinished work as a private draft.
- Generate one stable share URL for each set.
- Track revisions; editing a published set must not silently change what students are currently using until the lecturer submits the update for review.
- Show the lecturer whether a set is Draft, Under review, Published, Changes requested, Archived or Suspended.

### Resource Library integration — first release
- Submit the Link Set's single internal URL as one Resource entry.
- Preserve existing Resource metadata: category, subject, semester / study period, batch, link label and audience.
- Submit once for review; do not create one submission per child link.
- Use the existing Moderator / Manager / Admin review authority. The reviewer approves or rejects the collection as one unit and can leave a reason.
- On approval, create / activate one `portal_resources` row with the Link Set URL and the existing audience scope.
- The Link Set page must confirm the parent resource is approved, active and visible to the signed-in student before showing its contents.
- Deactivating, removing or restricting the parent Resource must also prevent access to the collection page.
- Use the existing resource click / helpful feedback / report-link mechanisms where technically compatible.

### Teaching and student support — later releases
- Course announcements targeted to an assigned course, semester or batch.
- Lecture timetable, practical / tutorial sessions and academic calendar.
- Assignment authoring with instructions, due dates, attachments / resource links and status.
- Student submission inbox, feedback and resubmission workflow.
- Quiz and practice-test builder with question banks and automatic marking for objective questions.
- Course Q&A and moderated discussion threads.
- Consultation / office-hour schedule and appointment requests.
- Attendance register and exportable attendance reports.
- Student engagement and resource analytics, with privacy-conscious aggregate reporting.
- Academic collaboration with Department Representatives and shared course resource planning.
- Downloadable course activity reports and scheduled summaries.

## Access and data ownership

- Lecturer accounts are separate from student, representative, support, manager, moderator, admin and developer credentials.
- Admin is the account owner / access authority for lecturers. Lecturer access is explicitly created or approved and assigned to one or more academic scopes.
- A lecturer can only create sets inside their assigned department / degree-course / subject scope.
- A lecturer must not choose a wider audience than their granted scope. Cross-department or public publication requires explicit review and approval.
- Account suspension, deactivation or removal must revoke active lecturer sessions.
- Keep actor, action, target and timestamp in the audit trail for account changes, set edits, submissions, reviews and publication state changes.
- Never expose draft or rejected collections to students.
- The student-facing collection page must check the student session and the parent resource's visibility; hiding a link in the UI alone is not authorization.

## Proposed data model

Use the existing relational database abstraction and support both PostgreSQL and MySQL. Do not put structured teaching records in Redis or MongoDB.

- `portal_lecturers`: independent lecturer account, password hash, display name, email, status, must-change-password, last login, created / updated metadata.
- `portal_lecturer_assignments`: lecturer-to-university / faculty / department / degree-course / subject / period scope and who granted it.
- `portal_lecturer_link_sets`: owner, academic scope, title, description, category, period, batch, requested audience, stable public identifier, status, current revision, linked Resource ID and timestamps.
- `portal_lecturer_link_set_items`: set ID, label, description, URL, link type, display order and timestamps.
- `portal_lecturer_link_set_revisions`: immutable submitted / published snapshots so review and student-visible content are reproducible.
- A unified review record (or a carefully extended existing review record) must identify the submitter role and source Link Set. Avoid pretending lecturer submissions are representative submissions.

The final schema must include foreign keys, useful indexes, bounded field lengths, status constraints, and migrations for PostgreSQL plus the MySQL install SQL. It must be added to the protected-table list where applicable.

## Implementation phases

### Phase 1 — identity and academic scope
- Add lecturer account storage, authentication, session handling, password change and sign-out.
- Add Admin-managed lecturer account creation, assignment, suspension, password reset and audit events.
- Add the protected `/lecturer` route and a responsive Lecturer Workspace shell.
- No lecturer may access another lecturer's records by changing an ID in the URL.

### Phase 2 — Link Set Builder
- Add relational persistence for Link Sets, items and immutable revisions.
- Add create / read / update / reorder / duplicate / archive operations.
- Validate HTTPS destinations, field sizes, item count, academic scope and CSRF / rate limits.
- Add a preview page and a stable internal collection URL.
- Drafts and review-pending content remain private to the lecturer and authorised reviewers.

### Phase 3 — single Resource publication
- Add one submission record per Link Set revision.
- Feed it into the existing resource review queue with a clear Lecturer source label.
- Reuse existing Moderator permissions (`resources.view`, `resources.approve`, `resources.reject`) and Manager / Admin review boundaries.
- Approval publishes one Resource entry whose URL opens the collection page.
- Rejection returns a reason; resubmission creates a new revision without losing the review history.
- Enforce audience scope on both the Resources row and the collection page.

### Phase 4 — course workspace
- Course overview, teaching materials, targeted announcements and lecture schedule.
- Integrate only with existing student / degree-course records and permissions.

### Phase 5 — assignments and student interaction
- Assignments, submission inbox, feedback, Q&A, office hours and notifications.

### Phase 6 — assessment and insights
- Quizzes, question banks, attendance, analytics and reports.

## Acceptance criteria for the first usable release

1. An Admin can create a lecturer account and assign its academic scope.
2. A lecturer can securely sign in, change the temporary password and see only assigned courses.
3. A lecturer can create a Link Set with multiple ordered HTTPS links, save it as a draft, edit and preview it.
4. The system generates one stable internal URL for the Link Set.
5. The lecturer submits that URL as exactly one Resource submission.
6. The review queue identifies it as a Lecturer submission and supports view / approve / reject under existing permissions.
7. Approval creates exactly one Resource entry; it does not create one row per child link.
8. A student who can see the Resource can open the collection and access its items.
9. A student outside the approved audience, an anonymous visitor, or a user with a guessed collection URL cannot bypass access checks.
10. Suspending a lecturer revokes their sessions and prevents new edits / submissions.
11. PostgreSQL and MySQL schema setup, API contract tests, permission tests, rendering tests and Link Set visibility tests pass.

## Out of scope for the first release

- Gradebook / official marks management.
- Automatic integration with external LMS platforms.
- File hosting that bypasses the platform's existing upload / storage policy.
- Public, unreviewed publication of lecturer collections.
- Direct messaging to every student outside the lecturer's assigned scope.

## Recommended build order

Build Phases 1–3 as one coherent release because a Link Set without secure lecturer identity, review and student visibility rules is not a complete feature. Build the remaining teaching benefits only after the core Link Set-to-Resource workflow passes its acceptance tests.
