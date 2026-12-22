# ULLMS workspace improvement brief

## Implementation prompt (English)
Act as a senior product designer, full-stack engineer and test lead for ULLMS, an official university learning platform. Inspect the current main branch before changing it; preserve existing routes, authentication, data, permission boundaries and public site layout. Improve the Translator Workspace as an independent team workspace, with dedicated sign-in, language assignments, task queues, side-by-side editing, placeholder validation, draft saving, progress, review feedback, and accessible responsive design. Admin must be able to enter the workspace using their existing Admin session to manage languages, translator accounts, assignments and reviews, without sharing credentials or impersonating a translator. Keep publication subject to existing approval rules. Add lightweight translation aids that work across scripts; do not send internal text to third-party translation APIs by default.

Refine the shared occasion ribbon into a compact, professional, responsive component; Christmas should retain its festive identity and gentle animation, but integrate with the ULLMS theme, never block content, and respect reduced motion. Keep existing seasonal schedules, previews and controls.

Provide one private support operations discussion shared by Support, Manager and Admin, with authenticated sender identity, bounded history, safe message rendering, CSRF/rate limits and no exposure to student chat or developer chat. Admin can still enter Support. Preserve existing student case handoffs. Audit the lecturer, representative, management and support workspaces for broken routes, permissions, workflow, layout and accessibility; fix evidenced problems, not speculative rewrites.

Use the existing Node/Express server-rendered HTML, CSS and JavaScript and database abstraction. Prefer small, reusable components, bounded queries, no unnecessary packages or continuous background requests. Maintain free-tier resource budgets. Make additive, reversible changes and verify on main with tests before considering deployment complete.

## Phases and acceptance
1. Inspect existing router, role guards, workspace components and data contracts. Resolve duplicate route handlers and access errors first.
2. Translator: canonical team entry, independent sign-in/account, Admin oversight entry, responsive task workflow, editor tools, server-side data authorization and regression tests.
3. Seasonal ribbon: one cohesive hierarchy, readable greetings, clear controls, limited motion, light/dark and mobile compatibility; no changes to date activation.
4. Support operations: dedicated shared internal group room for all three roles, existing case handoffs unchanged. Confirm role boundaries, message persistence, and bounded access.
5. Cross-workspace audit: lecturer, representative and management navigation, login boundaries, status handling, task flows and responsive design. Make targeted fixes and record remaining gaps.
6. Verify syntax, focused automated tests, full repository checks where dependencies are available. Validate on deployed staging/live authenticated sessions and at mobile/desktop sizes; distinguish verified from pending. Do not claim live visual QA or database verification without evidence.

Deploy via existing GitHub main -> Vercel workflow. Do not create paid services or expose credentials.
