# ULLMS translation workspace • implementation and handoff

Start from main. The starting point for this plan is 8cf8c8f, which introduced fragment navigation. Check the current files and tests before applying changes. Claude can use the public source and local fixtures. Leave production verification and merges to the maintainer. Never use real translation text or credentials in fixtures.

## One editing surface

1. Provide Simple (editor), Standard (list and editor, default) and Advanced (list, editor and contextual helpers). Save the choice per account on this device. Manual panel toggles are independent and reversible. Keep the same input node, selection, draft, QA, revision, role and language through mode changes. Use existing theme tokens, rem and editor settings. Focus mode remains independent.
2. Keep save actions labelled. Use accessible, titled icons for secondary actions. Put reviewer deletion away from Publish, with count and confirmation. Replace single-action disclosures. Expose input tools without moving Save. Show the actual Ctrl/Cmd+Enter action and Alt+Up/Down in help. Respect shortcut settings, IME and native selects.
3. Offer Library and Missing in-place. Fetch the existing authorized missing-phrases route only on demand. Retain page, query, language and editor when switching. Show real statuses, exact phrase IDs, useful empty and failure states. Keep reviewer import, registration and batch management on the full queue. Never infer live coverage from queue counts.
4. Keep a scratch editor for arbitrary source text, with explicit separation from publication. Reuse the toolkit for spelling, voice, dictionary, search and validation. Preserve independent typed text while changing phrases. Keep direct links, full management pages and no-JS fallback.
5. Test both roles, forbidden languages, private responses, racing selection, save failure, dirty navigation, mode persistence and empty results. Run node --test tests/translator*.test.js tests/phrase-navigation.test.js and the full check. Compare existing failures by name. Verify on production with read-only interactions. Check desktop and mobile, keyboard-only navigation, 200% zoom, Night and light themes, large fonts and reduced motion.

## Files and continuation

- pages/team/translator/phrases.jsx and pages/js/phrase-navigation.js own the fragment and history. Use phrase:leaving for cleanup and phrase:mounted to bind replacements. Keep shell-level controls outside the fragment.
- pages/team/translator/missing-phrases.jsx and lib/missing-phrases.js own role checks and database pagination. Never send full internal rows to the browser.
- lib/translator-layout.js, lib/translator-toolkit-view.js and pages/js/translator-*.js own the shared controls. Keep IDs unique and scope toolkit queries to their root.
- Follow-up after verifying the core flow: assess inline registration and assignment, task and corrections lists, and style-guide lookup. Reuse existing role checks, audit and CSRF. No automatic publication, background scanning, credentials, database migrations or new paid services.

## Implementation checkpoint

The editor modes, inline scan, input palette, shortcut hints, glossary, on-demand style guide and Scratchpad are implemented. Standard is the default. Simple and Advanced are stored per role and username. Manual panel toggles last for the current page. Missing shows a page of scan results, with navigation between registered phrases on that scan page. Use the scan pager for other pages. Use Open full queue for import, registration, verification and assignment.

The sidebar and mobile links now point at the shared library. The toolkit route still handles direct links and supplies the scratch editor on first use. Keep Scratchpad text in the dialog only. A full reload or leaving the page clears it. Do not duplicate the toolkit markup or expose publication controls there. Inspect pages/js/phrase-panels.js before changing the queue, scratchpad or guide. Continue with role-specific device testing and the remaining follow-ups above.

## Software-style layout (current)

- One toolbar row: status pills (All / Pending / Done with library counts, plus the missing scan), language, search, view options, add, bookmarks, CSV, Scratchpad and the three modes. The mode buttons are the only panel toggles.
- Paging sits under the list. The phrase number and state sit beside "English source". Previous, next, bookmark, delete and the save buttons share one bar; the delete form stays separate from the edit form.
- From 761px up the page fills the window and each column scrolls on its own.
- The help column has no tabs: glossary terms, similar translations, lookup, history and reviewer changes (when they exist), placeholder preview, dictionary and style guide. The phone-width preview was removed.
- pages/js/translator-tooltips.js shows each control's title on hover and keyboard focus. Every icon-only control needs a descriptive title.
- Read form targets with getAttribute('action'): buttons named "action" shadow form.action.
