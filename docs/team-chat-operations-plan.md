# ULLMS Team Chat — operational upgrade plan

## Phase one — scoped communication and desktop-first chat

- Keep the existing PostgreSQL team chat table and existing student-support ticket, reviewer, escalation and developer APIs. Do not merge their records into a staff channel implicitly.
- All eight internal roles use their own authenticated workspace URL. No account chooser, role switch or fallback to another session.
- Admin sees every operational room and private escalation. Manager coordinates moderator, support and academic role channels. Resource and support moderators see only their own global workstream channels; scoped moderators do not receive a global channel. Translators and developers remain under administration.
- Private contact to administration is personal, not shared with other members of the same role or the Manager. Admin can reply after a member starts a personal thread. Existing role-channel history is preserved.
- Desktop-first split-pane layout, conversation filter, clear timestamps, message author role, safe HTTP/HTTPS links, responsive conversation list, composer, drafts per thread, asynchronous send/edit/delete and browser history.
- Load only 100 latest messages per conversation and fetch earlier pages on demand. Visible-tab polling at 15 seconds; pause while hidden. No new package/service.
- Test authorization, CSRF, cross-account isolation, message link safety, responsive visuals and regression suite before merging from the development branch.

## Phase two — operational workflow

- Separate database-backed unread cursors and notifications. Admin inbox for private contacts including new-conversation initiation using authorized staff directory, search, optional archive, prioritization and read status.
- Add structured escalation/request cards linked to existing approval, support and resource records. Preserve workflow permissions, no duplicate approval data.
- Consider attachment upload only after private storage, file type and size limits, retention and access policies are defined. No decorative non-functional attachment button.
- Review legacy collaboration and representative/support-message histories before any explicitly approved migration; never mix student ticket contents with internal group chat.

## Phase three — responsive workspace navigation

- Audit ADMIN, manager and other workspace GET-only sidebar links. Use bounded on-demand fetch/partial content and history navigation where safe; don't preload every staff page.
- Retain native link fallback, CSRF, form submission, focus restoration, URL and Back/Forward. Existing POST add/delete/approval flows can reload until deliberately converted.
- Test browser navigation, session expiry, unsaved changes, keyboard and mobile behavior per workspace.

## Release process

Use a development branch, targeted tests, full GitHub Actions checks, PR to main, then Vercel deployment verification. Do not merge if a required check fails or is unavailable. Production multi-account QA is separate from automated mock-data coverage.

## Chat workspace redesign

The chat page keeps the shared theme boot and palette, with its own typography and layout styles.
The conversation list, compact message rows, reply, bookmark, unread cursor, pinned message and
message search are operational. Read markers and bookmarks are per account and pins are per room;
only Admin and Manager may pin in rooms they are authorized to access. The additive PostgreSQL
workflow migration runs with the existing advisory lock and retains historical messages.
Avatar initials are shown from actual account names. The mockup's photographs and example messages
are not part of the application.

Follow-up: attachments need a private, quota-limited storage policy; mentions need permission-scoped
recipient lookup and notification delivery; and request cards need links to the real approval or
support workflow. Keep these controls out of the composer until their backing functionality is ready.
