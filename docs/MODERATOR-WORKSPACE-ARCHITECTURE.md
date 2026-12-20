# Moderator Workspace — Architecture & Implementation Specification

**Status:** Approved product direction; implementation must follow the existing Management Workspace and database architecture.

## 1. Workspace boundaries

The Moderator Workspace is a separate authenticated workspace. It must not be embedded in or share a session with the Admin or Management Workspace.

- Admin remains the highest authority and retains all existing Admin Workspace functions.
- Manager creates and manages moderator accounts, moderator types, responsibility assignments, and moderator permissions from the Management Workspace.
- Each moderator signs in with an individual account and receives a separate moderator session.
- Moderators can only perform actions explicitly assigned to them.
- Moderators escalate work they cannot resolve to the Manager. The Manager escalates decisions outside Manager authority to Admin.

Suggested route namespace:
- `/team/moderator/login`
- `/team/moderator/dashboard`
- `/team/moderator/tasks`
- `/team/moderator/students`
- `/team/moderator/resources`
- `/team/moderator/support`
- `/team/moderator/escalations`
- `/team/moderator/activity`
- `/team/moderator/account`
- `/team/moderator/password`

## 2. Flexible moderator types

Moderator types are manager-defined records, not hard-coded application roles. Initial examples may include:
- Student Account Moderator
- Academic Moderator
- Support Team Moderator

The Manager may create, rename, deactivate, and describe additional types at any time. The application must not assume that only three types exist.

A type is an organisational label/template. It does not automatically grant every permission associated with its name. Effective access is derived from the moderator's explicit active assignments and permission grants.

## 3. Accounts and assignment model

- No fixed moderator-count limit. Support 10, 12, or more moderator accounts.
- One moderator may hold multiple types and multiple responsibilities.
- A moderator may be assigned only a subset of a type's work.
- Multiple moderators may share a type, with work divided by responsibility, scope, or assignment.
- A moderator may be assigned responsibilities across all three initial workstreams.
- The Manager creates the account, chooses a type (or multiple types), and assigns responsibility and scope.
- Each moderator has a unique username, own password, own sign-in, own session, account status, and first-login password-change flow.
- Deactivating or removing a moderator must revoke active sessions and prevent further actions immediately.

## 4. Permission model

Use least-privilege, explicit capabilities. Suggested capability families:

### Student accounts
- View assigned pending student applications.
- View student details required for review.
- Approve assigned student accounts.
- Reject or return an application for correction, if the Manager grants that action.
- View only assigned university/faculty/department/degree/semester scope, when scoped assignment is enabled.

### Academic resources
- View assigned resource submissions.
- Approve resources that pass the review criteria.
- Reject or request changes, if granted.
- Restrict access by resource category, department, degree, semester, or other supported scope.
- Never expose Admin-only resource configuration or global site settings.

### Support operations
- View assigned support cases/conversations.
- Reply, resolve, or reassign only when explicitly granted.
- Escalate unresolved or out-of-scope issues to the Manager.
- Do not grant global support-team account administration by default.

### Shared moderator capabilities
- View own dashboard and assigned task queue.
- View own activity.
- Create and track escalations.
- Manage own account and password.

The backend must evaluate the current moderator's effective capability and assignment scope for every page and API action. Hiding a menu item is not authorization. Unknown capabilities are denied. Moderator permissions must never inherit Manager or Admin capabilities.

## 5. Management Workspace integration

Add a dedicated Moderator Management area to the existing Management Workspace without removing or weakening current Manager features:
- Moderator overview and workload summary.
- Moderator accounts: create, edit, activate, suspend, deactivate, and revoke sessions.
- Moderator types: create, edit, deactivate, and inspect usage.
- Responsibility assignment: assign one or more workstreams and specific work scopes.
- Permission assignment: grant/revoke individual capabilities with clear descriptions and warnings.
- Workload and activity monitoring.
- Moderator escalations inbox, with resolve, return, or forward-to-Admin actions as appropriate.

Manager cannot grant Admin-only capabilities or bypass Admin decisions. The existing Admin Workspace and navigation must remain unchanged.

## 6. Escalation workflow

1. Moderator creates an escalation with a category, related record/case, explanation, and optional evidence.
2. Manager receives it in the Management Workspace and can resolve it, return it with guidance, or escalate it to Admin.
3. Admin receives only issues that require Admin authority and makes the final decision.
4. The outcome and status are visible to the relevant moderator, and all transitions are audited.

A moderator cannot escalate directly into an Admin-only action or mark an escalation as resolved without the required authority.

## 7. Audit and security requirements

Record actor, action, target, previous/new state where relevant, timestamp, and reason for:
- Account creation, changes, suspension, reactivation, and removal.
- Type creation and changes.
- Permission and responsibility assignment changes.
- Student/resource/support decisions.
- Escalation creation, forwarding, return, and resolution.
- Sign-in, sign-out, and security-relevant session revocation.

Use a dedicated moderator session cookie with HttpOnly, SameSite, Secure-on-HTTPS, a narrow path, expiry, CSRF protection for writes, and rate limits. Session validation must re-check that the account is active and its grants have not been revoked.

## 8. Data model direction

Use relational tables compatible with the existing PostgreSQL and MySQL database support. Suggested entities:
- moderator accounts
- moderator types
- moderator-to-type assignments
- moderator responsibility assignments
- moderator permission grants
- moderator escalation records
- moderator audit events (or the existing security-event/audit mechanism where suitable)

Keep assignment scope explicit and normalised. Do not store the only source of truth as an opaque JSON permissions blob. Add indexes for active accounts, type assignments, capability lookups, task queues, and escalation status.

## 9. Implementation and verification order

1. Inspect current student approval, resource review, and support workflows and identify reusable service methods.
2. Implement relational schema and store methods with PostgreSQL and MySQL compatibility.
3. Implement independent moderator authentication, session revocation, CSRF, and backend authorization.
4. Add Manager-side moderator types, accounts, assignments, permissions, and escalation management.
5. Add the independent Moderator Workspace shell, dashboard, task pages, activity, account, and escalation UI.
6. Connect only the approved existing workflows; do not duplicate or bypass their validation rules.
7. Add tests for permission boundaries, assignment scope, session revocation, escalation chain, and regression of Admin/Management workflows.
8. Run the full relevant test suite and visually inspect desktop, tablet, and mobile layouts before reporting completion.

## 10. Non-negotiable safeguards

- Preserve Admin Workspace functions and navigation.
- Keep Management and Moderator workspaces separate.
- Do not use moderator type as a substitute for explicit permissions.
- Do not impose a hard-coded maximum moderator count.
- Do not let moderators create accounts, types, or permissions unless a future explicit requirement grants it.
- Do not let moderators perform Admin-only or Manager-only actions.
- Do not claim a workflow is functional until its backend, database, UI, and tests are connected.
