---
name: authentication-ui
description: Design, build, and review ULLMS sign-in, sign-up, forgot-password, password-reset, email-verification, and related account-access interfaces. Use whenever changing authentication page UI, form UX, validation presentation, or responsive auth layouts.
---

# ULLMS Authentication UI Skill

Use this skill whenever building or redesigning the UI for **Login, Sign Up, Forgot Password, Reset Password, Email Verification, and account-access recovery**. It governs the user experience and presentation of authentication workflows. It does not authorize weakening or changing authentication/security rules.

## 1. Read the existing authentication flow first

Before editing, inspect the relevant parts of:

- `pages/account.jsx` — the student-facing account route dispatcher and form handlers.
- `pages/css/account.css`, `pages/css/global.css`, `pages/css/tokens.css`, and related account styles.
- `lib/student-signin.js`, `lib/student-profile.js`, `lib/signup-email-notice.js`, `lib/recovery-email.js`, and any helpers imported by the relevant handler.
- `server.js` — account routes, body parsing, security middleware, rate limits, and page asset injection.
- Relevant API routes only when the page actually uses them.

ULLMS pages are **server-rendered HTML**, not React components. Files with a `.jsx` extension contain ordinary JavaScript page functions and HTML template strings. Preserve that architecture.

The current student authentication routes are handled through `/account/:action?`, including:

- `/account/login`
- `/account/signup`
- `/account/forgot-password`
- `/account/reset-password`
- `/account/verify-email`
- `/account/resend-verification`

Do not assume the student flow also describes Admin, Developer, Support, Manager, Moderator, Lecturer, or Translator sign-in. Those are separate roles/workspaces with their own authentication and visual boundaries. Inspect the relevant login route before changing it.

## 2. Keep each screen focused on its user's immediate goal

### Login

The first view should make it immediately clear:

- Which account type is signing in.
- Which credential fields are required.
- Where to submit the form.
- Where to find account recovery and registration.
- What to do when the account is blocked, unavailable, or awaiting approval.

Use the correct autocomplete hints, such as `username` and `current-password`. A show/hide password control must be keyboard operable, have an accessible name, and must not change the submitted value.

### Sign Up

Sign-up is a larger data-entry workflow than login. Do not compress every field into a tiny card or present an overwhelming wall of inputs.

- Group fields by the user's mental model: identity, university/academic placement, contact information, security, and consent.
- Preserve the actual required/optional status and validation rules from the backend.
- Use conditional fields only when the real workflow requires them.
- Make campus/faculty/department and degree/period relationships understandable.
- Clearly communicate email-verification and Admin-approval requirements using the actual runtime configuration. Never promise an email will arrive when email delivery is not configured.
- Keep terms acceptance and privacy-related controls explicit.
- Preserve entered values after recoverable validation failures where the existing flow supports it.
- Do not invent selectable universities, faculties, departments, degrees, or semesters.

### Forgot Password

Use calm, reassuring language. Ask only for the identifier the current recovery flow actually accepts. Explain the next step without implying whether an account exists.

- Keep the response generic so a person cannot use the page to discover registered usernames or email addresses.
- Present delivery and recovery instructions based on the real mail/recovery-email configuration.
- Do not expose internal mail errors, account records, password hashes, reset tokens, or database details.
- Avoid a success message that falsely claims an email was sent when the server could not send it.

### Reset Password

- Show the password form only for a token the server has validated.
- Make expired or invalid links understandable without revealing account details.
- Explain password requirements beside the field.
- Include a confirmation field where the handler expects one.
- Show validation beside the form and prevent double submission while a request is in progress.
- Never put a reset token into analytics, third-party scripts, logs, or unrelated links.
- Respect the server's no-store and referrer-protection headers.

### Email Verification and Recovery States

Make success, expiry, retry, account-waiting, and failure states visually distinct and readable. Every state should explain what happened and the next available action. Do not invent a verification state or bypass the existing token/email flow.

## 3. Visual direction for ULLMS authentication

Aim for a professional, trustworthy university-platform experience:

- Clear page identity and a compact brand area.
- A focused content width; the form must be easy to scan without feeling cramped.
- Strong labels, comfortable field heights, readable helper text, and obvious validation.
- One primary submit action, with secondary navigation visually quieter.
- Consistent spacing, control radii, borders, and button behavior.
- Sinhala and English must both render and wrap naturally.
- Use the established theme tokens where the authentication page participates in user theme preferences.
- If a page intentionally has a fixed brand surface, keep foreground/background choices paired and accessible in all supported states.

Do not use a generic third-party sign-in template, oversized illustrations that push the form below the fold, excessive gradients, decorative blobs, arbitrary Unicode icons, or tiny low-contrast helper text.

For substantive layout changes, also load `.claude/skills/layout-design/SKILL.md`. For theme-aware colour changes, load `.claude/skills/theme-design/SKILL.md`. For general component quality, load `.claude/skills/frontend-design/SKILL.md`.

## 4. Form behavior and validation UX

- Put a visible label above every input. Placeholder text is not a label.
- Use the correct input type and autocomplete attribute.
- Mark required fields accurately; do not make optional fields appear required.
- Keep help text and validation messages beside the corresponding field.
- Preserve the user's entered information when a safe retry is possible.
- Use an error summary only when a long form has multiple errors; link summary entries to fields.
- Ensure focus moves to an actionable error or summary after an unsuccessful submission where appropriate.
- Do not rely on red borders alone; provide text and appropriate status semantics.
- Disable duplicate submission only while the real submission is pending.
- Distinguish field validation, account-policy restrictions, rate limits, network failures, and server unavailability.
- Do not clear credentials or form values unnecessarily after an error.
- Support password-manager autofill and keyboard navigation.

## 5. Security and business-logic boundaries

A UI redesign must preserve:

- Password verification and hashing.
- Session creation, cookie settings, expiry, and sign-out behavior.
- CSRF and same-origin protections.
- Rate limits, throttles, device checks, and security events.
- Reset/verification token generation, expiry, one-time use, and storage.
- Generic responses that prevent account enumeration.
- Signup policy, email-verification policy, Admin-approval policy, and blocked-account behavior.
- Existing route names, request field names, redirect behavior, and server-side validation.

Do not put secrets, passwords, reset tokens, session tokens, private account data, or database credentials in browser code, HTML data attributes, local storage, analytics, or logs.

Hiding a field or button is not an authorization check. The server remains responsible for every security decision.

If the user explicitly asks to change authentication behavior, inspect the complete flow and its tests before editing; keep the visual change and security change clearly separated.

## 6. Accessibility and responsive behavior

- Use a meaningful page heading, a form landmark, semantic labels, and clear status/error announcements.
- Keep focus indicators visible.
- Ensure password toggles, verification actions, and disclosure controls work with keyboard and touch.
- Keep text readable under Light, Dark, and applicable tone themes.
- Avoid horizontal scrolling at narrow widths.
- Stack signup field groups naturally on mobile and preserve logical reading order.
- Support browser zoom and larger text.
- Respect `prefers-reduced-motion`; never make form completion depend on animation.

## 7. Required checks

Before finishing:

1. Test GET and POST for every changed authentication route.
2. Test successful and unsuccessful login paths, invalid input, locked/throttled states, and policy-restricted states that the change could affect.
3. Test signup with valid and invalid data, including conditional academic fields and email-notice modes.
4. Test forgot-password with both registered and unregistered identifiers; the public response must not reveal account existence.
5. Test reset-password with valid, expired, malformed, and already-used tokens.
6. Check browser autofill, keyboard-only operation, focus, and error announcements.
7. Inspect desktop, tablet, and mobile layouts in the available browser.
8. Run `npm run check` and relevant tests.

Do not claim an email was delivered, an account was created, or a password changed unless the server confirms it. If browser or mail-server testing is unavailable, state that limitation clearly.

## 8. Completion checklist

- [ ] Login, signup, forgot-password, and reset-password remain separate, understandable workflows.
- [ ] The visual language matches ULLMS and the correct account/workspace type.
- [ ] Labels, hints, validation, loading, success, and error states are clear.
- [ ] The form works with keyboard, password managers, and mobile touch.
- [ ] English and Sinhala content remain readable.
- [ ] Existing routes, payloads, policies, and security checks are preserved.
- [ ] No account-enumeration or token-leak risk was introduced.
- [ ] Relevant tests and visual checks were run, with pending checks reported honestly.
