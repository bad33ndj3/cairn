# Overnight log of the UI overhaul

## Package 1: `tokens-three-themes`

Commit: see the report of this package.

### What was built

- `design/tokens.json` has three themes: `oled` (Black, the default), `light` and `lavender`. `dark` is gone.
- Values come from STYLE.md and the token sheet (they agree). Lavender takes the `oled` value for syntax colours, word-level diff, avatars, logo, `risk-high`, `status-*` and `file-test`. Only `code-control` differs in Lavender: `#cc92c8`.
- New colour tokens: `bg-brand`, `on-brand`, `attention`, `on-fill` (white in every theme) and `outline`.
- New size tokens: `size-status-bar` 32px, `size-list-row` 40px, `size-file-row` 48px, `size-file-list` 360px. `size-header` is now 44px.
- `scripts/build.mjs` writes `:root` with the `oled` colours plus all sizes, then one `[data-theme="<id>"]` block per theme. The build stops when a colour misses a theme, and names token and theme.
- `scripts/design.mjs` loops over the themes in `tokens.json`. New pairs: `on-action` on `action`, `on-fill` on avatar, status and risk fills, `on-brand` on `bg-brand`, `attention` as text, and at 3:1 `outline` and `accent` (focus ring) on `bg`, `bg-bar` and `bg-hover`. A value for a theme that is not listed fails too.
- Screens: `.avatar`, `.status` and `.level-high` use `on-fill`. `.btn` draws its edge in `outline`.
- Window test `Open the app:` in `tests/app.spec.ts`, feature map row "Themes" and page `features/themes.md`.
- The openspec change `openspec/changes/tokens-three-themes/`.

### The three `outline` values

| Theme | Value | How | on bg | on bg-bar | on bg-hover |
| --- | --- | --- | --- | --- | --- |
| oled | `#76767d` | text-muted 70% over bg | 4.66 | 4.28 | 3.70 |
| light | `#80878e` | text-muted 75% over bg | 3.51 | 3.64 | 3.13 |
| lavender | `#948fa1` | text-muted 70% over bg | 5.39 | 4.94 | 4.15 |

The brief said Light at 75% reaches 3.28:1 on bg-hover. Mixed over `bg` (`#fbfbfa`) in sRGB it reaches 3.13:1. Still above 3:1.

### Where the plan was wrong

- `size-header` is used by no screen. The review header grows with its title, branch line and tabs (about 170 px). So 56 to 44 px changes nothing on screen, and no test depended on 56. The window test checks the token value. The band of package 2 is the first to use it.
- Find on the page: all matches had `action`, the current one `accent`. In Black and Lavender those are the same colour, so `search.spec.ts` "Highlight" failed (one colour instead of two). All matches now take `attention` with `bg` text (`find.css`, `CodeDiff.tsx`). The current match keeps `accent`. Not drawn in the design (BUILD.md section 6), so this is my choice.
- The openspec change `read-merge-request` has an `appearance` capability with dark, light and OLED, a remembered choice and "follow the computer". This package does not touch it. Package 11 should reconcile it with `design-tokens`.

### What I decided myself

- `.btn` is the only control that uses `outline`. Fields, labels and keys keep `text-muted` (full strength): they are not secondary buttons, and changing them is restyling.
- The focus ring on the band (`on-brand` on `bg-brand`) is covered by the 4.5:1 text check of the same pair. No separate 3:1 line.
- No contrast test in `src/shared/`, as decided.
- The screenshot label in `tests/app.ts` says `oled` instead of `dark`.

### Checks that ran here

- `./check --quick`: whitespace, links, design (contrast), `openspec validate --all --strict`, types, rule tests. All passed.
- The contrast check broken on purpose: Lavender `code-control` back to `#c586c0` (4.43 on diff-added-bg), a missing Light `attention`, a Light outline of 2.78 on bg-hover. Each failed with theme, tokens and ratio. Then restored.
- Screenshots (oled, 1440 px): start and recent list, conversation, a spec document, a code diff. No hard-to-read text or control. They were not committed (`.verify/` is ignored).
- Full `./check`: see "Full check" below.

### Full check

Two full runs of `./check` under the virtual screen (env.sh). Every step before `npm run test:app` passed both times.

- Run 1, before the find fix: 281 passed, 16 failed, 21 skipped. 15 failures were the baseline list. The 16th was `search.spec.ts` "Highlight: all matches, the current one looks different" (one highlight colour instead of two): a real failure from this package. Fixed (see above); it then passed alone.
- Run 2, the final code: 282 passed, 15 failed, 21 skipped. 14 failures are in the baseline list (`app.spec.ts` lines moved by 13 because of the new test). Baseline "Drag over the numbers 36 to 44" passed this time.
- The 15th, `code.spec.ts` "drag from a removed line to an added one: the comment is on the new version", is flaky here, not new: alone it failed twice, passed three times, then failed three times. On the code of the last commit (this package taken out, then put back) it also failed twice in a row together with "Drag over the numbers". Same error as that baseline test: the "New thread on lines …" text never shows after a mouse drag under the virtual screen.
- The errors of the baseline failures match `base.log`.

### What is left

- Choosing and storing a theme, and the fallback of an unknown stored id: package 11. It must set `data-theme` on `<html>`: the shadow tokens use `var(--accent)` and are defined in `:root`.
- `color-scheme: dark` in `style.css`, `CodeDiff.tsx` (`themeType: 'dark'`) and `diagram.ts` (mermaid dark) stay dark. That matters once Light can be chosen.
- The test title "Start screen and review, dark theme" in `tests/search-anything.spec.ts` still says dark; it runs in `oled`.
- Light and Lavender were not looked at in the window: nothing can switch to them yet.

## Package 2: `app-frame`

Commit: see the report of this package.

### What was built

- One frame around every screen (`src/renderer/main.tsx`): the band on top, the screen, the status bar at the bottom. Both stay in the page when the screen changes.
- Band (`src/renderer/Frame.tsx`, `frame.css`): 44 px (`size-header`), `bg-brand` with `on-brand`. Stones mark (inline SVG, `currentColor`) and the wordmark "cairn" (18 px as on the lean build page, weight 850, extra room before the n). In a merge request: "Merge requests" (back), `project!iid` and Open in GitLab. These left the review header.
- Contour lines: 8 SVG paths drawn once, moved by CSS (`flow`, `breathe`). Paused while `document.visibilityState` is hidden (class `still`), off under `prefers-reduced-motion`, gone below 1100 px, masked at both ends in their own flex zone.
- Search field in the band: an input without its own value. Click, Enter, ArrowDown or the first typed or pasted letter opens Search anything with those letters (`openSearchAnything()` exported from `SearchAnything.tsx`). Placeholder "Search, or paste a GitLab link" on the start screen, "Search files and words" in a merge request. Focus ring `on-brand`.
- Status bar: 32 px (`size-status-bar`), `bg-bar`. Connection and account, "Checked … ago" with a Refresh button, "Pipeline failed" (opens the pipelines in GitLab), "N pending comments, kept on this computer".
- Facts store `src/renderer/facts.ts` (not `frame.ts`: it would clash with `Frame.tsx` on a Mac disk that ignores case): `useScreenFacts()` (review and overview tell theirs) and `tellLogin()` (start screen). The rule of the connection words is `src/shared/connection.ts` with unit tests.
- Overview: its own "Checked 12 s ago" line and Refresh moved to the bar. Review: "Read from GitLab at", Refresh, the quiet words and "Pipeline failed" moved to the bar.
- New tokens: `weight-wordmark` (850) and `space-wordmark` (0.085em). The design check rejects raw values, so both are tokens.
- `.panel`, the update line and the low Cmd+F bar sit above the status bar.
- Window tests `tests/frame.spec.ts` (6 tests), feature map row "App frame" and page `features/frame.md`. The openspec change `openspec/changes/app-frame/`.

### Section 5 rows

- "GitLab does not answer, or too many requests" and "Offline": in the bar. The words are the ones the review already had: "GitLab does not answer. cairn keeps trying." and "GitLab asks cairn to wait.". "You are offline. You can read on." when `navigator.onLine` is false. Only a problem of a background check is said out loud (live region), once. Confirmed in `src/shared/watch.ts` and `tests/watch.spec.ts`: last data is kept, the wait doubles up to 5 minutes, and a Retry-After wait is honoured. No new network behaviour.
- "A line above the list" of the same row: not built. The overview keeps its own "The list could not be loaded" line (package 3).

### Where the plan was wrong

- The lean build page hides "Pipeline failed" in the bar (it shows only with `lean="0"`), but BUILD.md package 2 and D7 put it there. I built it in the bar and removed it from the review header. Scenario renamed to "Failed pipeline in the status bar" in `read-merge-request`.
- The design draws one button "Checked 4 s ago". I kept the time as text and a separate button named "Refresh": the pending comment notice says "click Refresh", the scenario "Nothing new" says the Refresh button does not change during a look, and many window tests press "Refresh". A button whose name ticks every 10 s breaks all three.
- The account: cairn knows no user name outside a merge request, so the bar says "gitlab.com · you", like the design. Before the login is known it says only "gitlab.com".
- The band makes the page 76 px shorter. That exposed a bug in the place keeper: a new comment field that opened half below the page was scrolled into view, but the keeper kept the height from the moment of focus, so a look with news put it 38 px lower. The keeper (`src/renderer/keeper.ts`) now also takes the field's height on `input`. Baseline test "While the user types" now passes here.

### What I decided myself

- No top navigation (Merge requests, Settings) on the start screen: there is no settings screen yet (package 11).
- The start screen keeps its "cairn" heading and its own field. Restyling it is package 3.
- The bar's "Checked" time is never in a live region; only the connection words are. The live region is always in the page and empty when all is well.
- Sign-in problems show "gitlab.com · not signed in" in the bar but are not said out loud: the banner already does (the "Login expired" test counts announcements).

### Checks that ran here

- `./check --quick`: whitespace, links, design (contrast and tokens), `openspec validate --all --strict`, types, rule tests (492 passed, 5 skipped). All passed.
- `tests/frame.spec.ts` alone: 6 passed.
- Full `./check` under the virtual screen: every step before `npm run test:app` passed. `npm run test:app`: 291 passed, 12 failed, 21 skipped. All 12 failures are in the baseline list, with the same errors as `base.log` (app.spec lines moved by 13, as in package 1). Three baseline tests passed this time: `code.spec.ts` "Show lines above, Inline", `code.spec.ts` "Drag over the numbers 36 to 44" and `watch.spec.ts` "While the user types" (fixed by the keeper change).
- After the full run, `src/renderer/frame.ts` was renamed to `facts.ts` (imports only). Then `./check --quick` and `tests/frame.spec.ts` ran again: all passed. The full window run was not repeated for this rename.
- Screenshots (oled, 1440 px) of the start screen, a merge request with a pending comment, and the bar with GitLab cut off. Not committed (`.verify/` is ignored).

### What is left

- Light and Lavender were not looked at in the window (no theme switch yet, package 11). In Lavender the band is light purple with dark text; the field inside it keeps `bg` and `text`.
- Package 3 can drop the overview's inline problem line once the list gets its line above it.
- Package 4 (header): the review header now starts with the title; the back link and Open in GitLab are in the band.
- The "Offline computer" scenario has a unit test only; Electron's `setOffline` was not tried in a window test.

## Package 3: `merge-request-list`

Commit: see the report of this package.

### What was built

- The overview on the start screen is a list of rows of 40 px (`size-list-row`) on one line: title with `project!number · author`, next step in bold, viewed files (dots up to 10 files, a bar above), risk, one status with its icon, and the age. A long title is cut with the full title in the tooltip, so the next step stays on the row. Below 1180 px the viewed and age columns hide.
- A heading "N merge requests need you" (your review and your own, no drafts, in the chosen project).
- A scope switch (All, To review, Mine) and four status filters with counts (Ready to merge, Blocked, Waiting for approval, Open threads). Zero stays visible. Counts follow scope, project and search, not the status filter itself.
- A project picker ("Projects: All 14") with a search field and the number that needs you per project. It only shows with more than one project.
- Groups "Waiting for your review", "Your merge requests" and "Waiting for the author" (the last one was computed but never shown before) and the drafts. Each head is a `<summary>` that folds, and sticks to the top while its rows scroll.
- Up and down move from row to row and over the group heads. Down in the start field goes to the first row. Enter opens.
- Scope, filter, project, folds and scroll position live in memory next to the last list (`view` in `Overview.tsx`), so coming back from a merge request finds the same place. Signing out clears them.
- Section 5, "GitLab does not answer / too many requests": the line above the list ("GitLab does not answer. The list is from 12 s ago. cairn tries again by itself."). The overview now also retries after a failed check with a growing wait (`retryIn()`, built on `pauseAfter()` of `watch.ts`, and never sooner than GitLab's Retry-After). Before, it only asked again every 5 minutes and on focus.
- One status per row by the order of RULES.md: `statusOf()` in `src/shared/overview.ts`, with filters, scopes, picker counts and the line as unit-tested rules beside it.
- Main: new IPC `overviewStates()` (no arguments). It asks each merge request of the last list on its own (`gitlab.facts()`: `head_pipeline`, `has_conflicts`, `blocking_discussions_resolved`, `detailed_merge_status`, `draft`), 6 at a time. The window calls it right after `overview()`; the last states stay until the new ones are there.
- "Recently opened" rows are one line of 40 px too. Signed in, the start screen no longer shows the "cairn" heading and tagline (the band has the wordmark), and the sign-in line moved below Recently opened.
- New file `src/renderer/list.css`. A `.seg` (segmented buttons) and `.sr-only` class live there; later packages can reuse them.
- Fixtures in `tests/fake-gitlab.ts`: `fifty({ width })` (50 merge requests in 14 projects `projects14`, 30 to review, 15 own, 5 for the author, all statuses) and `inOneProject()`. `other()` takes `pipeline`, `conflict`, `threads`, `draft` and `merge`. As in GitLab, the list answer has no `head_pipeline`.
- Window tests `tests/merge-request-list.spec.ts` (8 tests), feature map row "Merge request list" and page `features/merge-request-list.md`. The openspec change `openspec/changes/merge-request-list/`.

### Where the plan was wrong

- The lean build page draws no scope switch and no status filters (only the full page has its own filters). BUILD.md sections 3 and 4 and DIRECTION.md ask for them, and the brief named them, so I built them in the `.seg` look of the design's other filters.
- The lean row draws three columns: threads (a count), approved ("1 of 2") and pipeline. RULES.md and APP.md say one status per row. I built one Status column. Three columns would need two more requests per merge request (discussions and approvals); see the openspec Open Questions.
- The list of GitLab has no pipeline. Asking each merge request inside `overview()` would push the 70-merge-request test past its 2-second limit (about 2.1 s), so the status comes in a second call after the list. Measured: 985 ms for 50 merge requests at 100 ms per request, at most 6 at once.
- `detailed_merge_status` names only one reason, so "Waiting for approval" can hide behind another reason such as `need_rebase`. Written in design.md.

### What I decided myself

- The start screen keeps its own field "Search, or paste a link to a merge request": many tests and Enter-to-open use it, and the band field opens Search anything. Only its heading went.
- Status colours: ready `success`, pipeline failed and conflict `danger`, open threads `attention`, the rest `text-muted`. The scenario "Own merge request is ready" in `merge-request-overview` no longer says it is the only row with a colour.
- "No reviewer yet" is not shown: it needs the chosen projects of package 11.
- The group head sticks at `top: calc(-1 * var(--space-16))`, because `.start.home` has 16 px padding and a head with `top: 0` left rows visible above it.
- Ticked task 4.1 of `merge-request-overview` ("Waiting for the author" in the list).

### Checks that ran here

- `./check --quick`: whitespace, links, design, `openspec validate --all --strict`, types, rule tests (all passed).
- Full `./check` under the virtual screen: every step before `npm run test:app` passed. `npm run test:app`: 299 passed, 12 failed, 21 skipped. All 12 failures are in the baseline list, with the same errors as `base.log` (app.spec lines moved by 13, as in packages 1 and 2). Three baseline tests passed this time: `code.spec.ts` "Show lines above, Inline", `code.spec.ts` "Drag over the numbers 36 to 44" and `watch.spec.ts` "While the user types".
- After the full run I added 16 px of space above the list (`list.css`, two margins). Then `./check --quick` and `tests/merge-request-list.spec.ts` plus `tests/overview.spec.ts` ran again: 22 passed. The full window run was not repeated for this.
- Screenshots (oled, 1440 x 1000) of 50 rows scrolled, a 120-character title, the filters, the picker with a search, one project, GitLab not answering, and Recently opened. Not committed (`.verify/` is ignored).

### What is left

- Light and Lavender were not looked at (no theme switch yet, package 11).
- "No reviewer yet" and choosing projects: package 11.
- The "Too many requests" line has a unit test only (`listLine`, `retryIn`); the window test covers "GitLab does not answer".
- Key hints (↑ ↓ ↵) are `lean="0"` and not built.

## Package 4: `merge-request-header`

Commit: see the report of this package.

### What was built

- The header of a merge request (`src/renderer/Review.tsx`, `style.css`): the title with `!number`, at most two lines (`-webkit-line-clamp`), the full title in the tooltip. Finish review sits top right on the line of the title and says "Finish review · 2 pending".
- One line below: the state as a bold word (Open, Draft, Merged, Closed; the pill is gone), "Sam wants to merge `branch` into `main` · opened 2 d ago" ("You want to merge" for your own, "asked to merge" once merged or closed), and a quiet button "Copy source branch name". Both branch names are cut in the middle at 44 characters, the full name in the tooltip; the button copies the full name through the existing `window.cairn.copy` and says "… is copied.".
- One sentence that says whose turn it is, with an icon and the tone colour (`attention`, `success`, `text-muted`). Take back approval stays next to it.
- Tabs "Conversation N open" and "Files N" (count in `text-muted`), and right of them "+12 −12" in `success` and `danger`.
- The rule `src/shared/header.ts` with `src/shared/header.test.ts` (16 tests): `turnOf()`, `unanswered()` (threads on your own merge request where someone else wrote last), `cutMiddle()` and `lineCounts()`.
- Window tests `tests/merge-request-header.spec.ts` (4 tests, the five cases plus new commits while you read, long title, long branch, copy, merged with a comment). Feature map row "Merge request header" and page `features/merge-request-header.md`. The openspec change `openspec/changes/merge-request-header/`.

### The order of the sentence

Merged, closed, your own (answer N threads / your draft / waiting for the reviewers), new commits while you read, you approved, someone else's draft, new commits since your review, answers in your threads, you decided ("You requested changes. Waiting for Sam." / "You sent your comments." / "You reviewed this."), and else "Your turn: 3 files left, 2 pending comments". The full table is in the openspec design.md.

### Where the plan was wrong

- The design has four tabs (Conversation, Files, Commits, Pipelines). Commits and Pipelines have no screen until package 10, so only Conversation and Files show. I did not route Commits to "Since your review": that view shows changes, not commits, and only for a returning reviewer.
- The design's own merge request says "Ready to merge" in green. The review does not know GitLab's merge state (`detailed_merge_status`); only the list of package 3 asks it. So your own merge request says "Your merge request. Waiting for the reviewers.". Package 9 (merge) needs the merge state in the review anyway and can change this sentence.
- The design hides Finish review on your own merge request and shows "Back to draft". I kept Finish review (pending answers must still be sent together) and did not build Back to draft (D5: package 9, and it would open GitLab).
- A title of 200 characters fits on two lines at 1440 px. The test uses 400 characters, so the two-line limit is really reached.
- "Merged by noor · 10 minutes ago" from the states card: the snapshot has no merged_by or merged_at. The sentence says "Merged. You can still read and comment."

### What I decided myself

- "You approved this" comes before new commits, as `groupOf()` in the list does. When GitLab drops the approval on a push, the new commits win.
- "New commits while you read" counts only for someone else's merge request: on your own a newer version is your own push.
- The turn sentence is not a live region. It changes with every viewed file; the old decision words were `role="status"`, but the decisions are already said by the `said` region.
- The line counts hide when GitLab left out a file or a diff (they would be too low).
- Two existing tests changed their selector, not their meaning: `watch.spec.ts` "Something new" reads `.turn` instead of `.decided`; `app.spec.ts` "Open the app" checks the white text on a fill on `.avatar`, because the state pill is gone. `watch.spec.ts` "New commit: the open file stays" looks for "1 new commit since your review" inside the "Since your review" region, because the header sentence now says it too (strict mode found two).

### Checks that ran here

- `./check --quick`: whitespace, links, design, `openspec validate --all --strict`, types, rule tests. All passed.
- `tests/merge-request-header.spec.ts` alone: 4 passed. With `app.spec.ts` "Open the app" and `watch.spec.ts` "Something new": 6 passed.
- Full `./check` run 1 under the virtual screen: every step before `npm run test:app` passed. `npm run test:app`: 302 passed, 13 failed, 21 skipped. 12 failures are in the baseline list with the same errors as `base.log` (app.spec lines moved by 13, as before). The 13th, `watch.spec.ts` "New commit: the open file stays", was mine (strict mode, see above). Fixed; alone it passed twice. Three baseline tests passed: `code.spec.ts` "Show lines above, Inline", "Drag over the numbers 36 to 44" and `watch.spec.ts` "While the user types".
- Full `./check` run 2 was cut off halfway by the usage limit of the orchestrator; it counts for nothing.
- Full `./check` run 3, after the fix, by the orchestrator under the virtual screen: every step before `npm run test:app` passed. `npm run test:app`: 303 passed, 12 failed, 21 skipped (53.9 min, with two other test runs on the machine). All 12 failures are in the baseline list. Not run in CI: draft PRs skip the macOS job.
- Screenshots (oled, 1440 x 900) of your turn with a pending comment, approved, your own with a long title and branch, and merged. Not committed (`.verify/` is ignored).

### What is left

- Commits and Pipelines tabs: package 10 adds them to the `nav.tabs` in `Review.tsx`.
- "Ready to merge" for your own merge request and Back to draft: package 9.
- Light and Lavender were not looked at (no theme switch yet, package 11).

## Package 11: `settings-and-first-run`

Commit: see the report of this package.

### What was built

- A settings page (`src/renderer/Settings.tsx`, `settings.css`). The band shows "Merge requests" and "Settings" outside a merge request (`aria-current="page"` on the current one). In a merge request the band keeps the way back instead.
- Theme: three cards, Black, Light and Lavender, each with a small diff in its own colours. The preview sets `data-theme` on its own element, so the token blocks of `tokens.css` colour it; no raw colours.
- Theme and text size are stored in the window's local storage (`theme`, `textSize`), as `layout` and `fileList` already were. `src/renderer/look.ts` puts them on `<html>` (`data-theme`, `data-text`) before the first paint and at every change. `themeOf()` and `textSizeOf()` in `src/shared/settings.ts` turn any unknown value (the old `dark`, rubbish) into `oled` and `normal`.
- Text size: Normal, Large, Larger (the 14, 16 and 18 px steps of the design). `design/tokens.json` has a new `textSize.sizes` list (scale 1, 1.1429, 1.2857). `scripts/build.mjs` writes every `fontSize` token and `leading-code` as `calc(<px> * var(--text-scale))`, and one `[data-text="<id>"]` block per size. Control heights and row sizes stay.
- Open files in and Code changes write the same `fileList` and `layout` keys the review reads. No change to `Review.tsx` or `CodeFile.tsx`.
- Accounts: "gitlab.com, signed in as you. Uses cairn's own login in your browser." and "Check connection" (new IPC `checkConnection()`: forgets the remembered user and asks GitLab `user`). Signed out, the row offers "Sign in with GitLab". The GitHub row is left out.
- Projects: new `setting` table in `cairn.db`. `overview()` stores the open merge requests per project of each list and skips the projects that are off before asking anything more about their merge requests. New IPC `projects()` and `chooseProject(name, on)`. A project that is off stays in the settings list (with its last count) so it can come back.
- Reading order from your agent: the design's sentence and "Copy skill", which copies `skills/reading-order/SKILL.md` (imported with `?raw`) through `window.cairn.copy`. A line says the skill needs the script next to it.
- First run, step 1: on the signed-out start screen a card "Connect to GitLab" replaces the old "cairn" heading, tagline and sign-in line. The link field and Recently opened stay below it. "You are signed out." shows in the card.
- Diagrams and code colours follow the theme: the diff registers one highlighter theme per id (`cairn-oled`, `cairn-light`, `cairn-lavender`), diagrams are cached per theme and source, and Mermaid's dark mode is off in Light. `color-scheme: light` for the Light theme.
- Window tests `tests/settings.spec.ts` (8 tests), unit tests `src/shared/settings.test.ts` and a "Projects" test in `src/main/overview.test.ts`. Feature map row "Settings" (last row) and page `features/settings.md`. The openspec change `openspec/changes/settings-and-first-run/`.

### D4, checked

cairn signs in with its own OAuth login (PKCE, loopback callback) in the browser: `src/main/oauth.ts`, `openspec/config.yaml` ("It does not use glab") and the change `remove-glab`. `tests/app.ts` even refuses `CAIRN_GLAB`. APP.md is right; the design's first run and Accounts text are out of date. Corrected: no "You are already signed in with glab", no "Use this login", no "Uses the login of glab". The card says cairn opens GitLab's own page in the browser and never sees the password.

### Where the plan was wrong

- The design's first run is a screen of its own with "Step 1 of 4". Every window test starts in a new folder and signs in from the start screen (`doctor()` looks for the link field), and offline reading needs the link field without a login. So step 1 is a card on the signed-out start screen, not a separate screen. "Step 1 of 4" and "Use another GitLab" are left out: there are no steps 2 to 4, and cairn talks to gitlab.com only. The last line says "Next: open your first merge request. Projects, theme and text size are in Settings."
- The design shows the band places only on home and settings, not on the first run. I show them on the signed-out start screen too, so the theme can be chosen before signing in.
- `merge-request-overview` said a project that is off keeps the merge requests where the user is author or reviewer. Every merge request in the list is one of those, so the switch would do nothing. BUILD.md wins: the rows leave at the next check. I changed that scenario.
- Projects without an open merge request of the user cannot be listed: GitLab's list of merge requests is the only source. The "Find a project" search is `lean="0"` and not built.
- "N open" counts the open merge requests of the user in that project (reviewer or author), drafts included, not all open merge requests of the project.

### What I decided myself

- Theme and size in local storage, not in SQLite: they must be there before the first paint, and the two review choices already live there. Projects are in SQLite because main filters the list.
- Text size scales tokens, not the zoom of the window: zoom would also grow widths and fight the View menu's zoom.
- `tokens-three-themes`: the scenario "Nothing stored" became "Nothing chosen", and the requirement says the choice comes with this change. `read-merge-request` `appearance`: the themes are Black, Light and Lavender, and the first start uses Black (not the computer's setting, D2).
- `tests/app.spec.ts` "Open the app": `<html>` now always has `data-theme="oled"`; the test checked that the attribute was absent. It still checks that no theme is stored.
- The current place in the band has a light `on-brand` fill and bold text, not the accent colour: on the Lavender band the accent is the band colour.
- Check connection shows the user's name and username from GitLab (`Robin (@robin)` in the fake). It never shows a token.

### Checks that ran here

- `./check --quick`: whitespace, links, design (contrast and tokens), `openspec validate --all --strict`, types, rule tests. All passed.
- `tests/settings.spec.ts` alone: 8 passed.
- `src/main/overview.test.ts` "Projects": passed.
- Full `./check`: see below.
- Screenshots (oled, 1440 x 900) of the settings page in Black, Light and Lavender, with Larger text, the projects part, and the first run card.

### Full check

One full run of `./check` under the virtual screen (env-settings-and-first-run.sh), with other builders' suites running at the same time. Every step before `npm run test:app` passed (rule tests 534 passed, 5 skipped). `npm run test:app`: 311 passed, 12 failed, 21 skipped (54.8 min). All 12 failures are in the baseline list, with the same errors as `base.log` (app.spec lines moved by 14 now). Three baseline tests passed this time: `code.spec.ts` "Show lines above, Inline", "Drag over the numbers 36 to 44" and `watch.spec.ts` "While the user types". No failure outside the baseline list. The log is `proof/settings-and-first-run/check.log`.

### Compared with the rendered design

- Card order: the design shows Lavender, Black, Light; the app shows Black, Light, Lavender (the order of `tokens.json`, Black first as the default).
- Chosen state: the design colours the chosen theme name and segment text in `accent`; the app uses the existing `.seg` look of package 3 (bold text, accent underline) and an accent edge on the card, so all segmented controls in cairn look alike.
- The first run card is 720 px wide (the width of the link field under it), the design 560 px; no step counter, no "Use another GitLab", and the corrected sign-in text (D4).
- The Accounts text says cairn's own login instead of glab, and the GitHub row is left out, both as planned.
- These were found after the full run and not changed, so the committed code is the code that ran.

### What is left

- First run steps 2 to 4 (not drawn).
- The theme button in the status bar and the project search are `lean="0"`.
- A diff that is open while the theme changes keeps its old syntax colours until the next file; today Settings is only reachable outside a merge request, so this cannot happen.
- The band search placeholder is cut at Larger text in a 1440 px window ("Search, or paste a GitLab li…"). Nothing else was cut in the screenshots.
- `merge-request-overview` tasks 3.1 to 3.3 and 5.1 to 5.3 stay open: they also ask for a project search over all projects and a four-step setup.

## states-follow-up

Commit: see the report (SHA not written here).

### What was built

Three rows of BUILD.md section 5 that belonged to packages already done, each with a window test against the fake GitLab (`tests/states.spec.ts`):

| Row | Where | Test |
|---|---|---|
| No access, or the merge request does not exist | Full screen, Back | `states.spec.ts` "No access: a merge request that GitLab does not give takes the whole screen, and Back goes to where the user was" (from the start screen and from Search anything inside a review). Also `app.spec.ts` "a wrong link keeps the text…" (updated: it clicks Back, the no-access words are still checked). |
| Offline | Status bar | `states.spec.ts` "Offline: the status bar says so, reading goes on and a new comment stays on this computer" |
| GitLab says too many requests | Status bar and the line above the list | `states.spec.ts` "Too many requests: the list stays with its age, the line above it and the status bar say so, and cairn waits as long as GitLab asks" |

- `src/renderer/StateCard.tsx` (new): `StateCard` (icon, what happened, what you can do: the card of the States screen) and `NoAccess`. `src/renderer/states.css` (new) holds the card and the cover. Later states can reuse `StateCard` (tones `fail` and `warn`).
- `main.tsx`: `App` keeps the link GitLab did not give. A `main` named "Cannot open the merge request" covers `.screen`; the screen behind stays mounted and `inert` (wrapper `.screen-body`, `display: contents`). Back removes the cover, so the start screen keeps the typed link and an open review keeps its place.
- `Start.tsx` and `SearchAnything.tsx` hand a `no-access` problem (HTTP 404) to the cover. Other problems keep the line with Try again.
- `Review.tsx`, one line: a comment added while `navigator.onLine` is false no longer raises the red "GitLab did not answer" banner; the problem goes to the quiet state that the status bar shows. Online, the banner is as before.
- openspec change `states-follow-up` with capability `states-and-failures` (three scenarios). Feature map: page `states.md`, three rows at the end of the table.

### Where the plan was wrong

- "Offline: today only a unit test" was right for `navigator.onLine` = false. "GitLab does not answer" (the fake cut) and the 429 in the bar inside a review already had window tests in `tests/frame.spec.ts`; the new 429 test covers the start screen list line plus the bar, and the `Retry-After` wait.
- Offline, the review showed a red banner as soon as a comment was added. The row says "Status bar", and the design's offline card has no banner, so that was changed (see above).

### Decided myself

- The no-access screen is a cover over the current screen, not a new place, so Back costs nothing and works from Search anything inside a review too.
- No Try again on it (a 404 stays a 404) and no Escape for Back (Escape already closes Search anything and Cmd+F).
- Offline in the test = `page.context().setOffline(true)` (the window's `navigator.onLine` and `offline` event) plus the fake GitLab cut (main uses Node's fetch, which the offline mode does not touch).
- 429 in the test uses `Retry-After: 120`: main retries a 429 by itself when the wait is 60 s or less, so only a longer wait reaches the screen. The test checks no new list request in 110 s and one after 121 s.
- A file never fetched cannot show offline; the test checks that it says so ("This file needs a connection, because it was never fetched before.").

### Checks that ran locally

Full `./check` once, after the last change (log: check.log in this folder): whitespace, links, design, `openspec validate --all --strict`, types and `test:rules` (534 passed, 5 skipped) passed. `test:app`: 314 passed, 12 failed, 21 skipped. All 12 failures are on the baseline list; the two search-anything ones and the login one fail with the same error as in base.log. The three new tests and the updated `app.spec.ts` test passed, also alone before the full run.

### Left

- The list's `focus` handler and the 5-minute interval in `Overview.tsx` can still ask GitLab before `Retry-After` is over (only the retry timer honours it). Not changed here; a small follow-up.

## Package 10: commits-and-pipelines

Commit: see the report of the builder (one commit on `build/commits-and-pipelines`, on top of the package 4 base).

### What was built

- Two tabs in `nav.tabs` of `src/renderer/Review.tsx`, after Conversation and Files: "Commits N" and "Pipelines N". The counts come after the page, in the background. The file list hides on these tabs. `Open` got a `part` field ('commits' | 'pipelines').
- Commits (`src/renderer/Commits.tsx`): all commits, newest first, grouped by "Today", "Yesterday" or a date. Each row: initial of the author, title, "Sam authored 4 s ago", +added −removed, the short id, a copy button (full id, through `window.cairn.copy`) and Open in GitLab. Below: the files of the commit with their number in the reading order; a file that the merge request changes opens in the Files tab.
- Pipelines (`src/renderer/Pipelines.tsx`): the newest pipeline on top (status badge, number, "latest of 15", commit, duration, age, Open in GitLab), its stages side by side with their jobs, and the log of the first failed job. Below: "All pipelines 15", "7 passed · 8 failed", and a table with status, number and source, commit, stage icons, duration and age. Choosing a number shows that pipeline on top.
- A job that never started says why instead of a log ("This job starts by hand. It has not run yet.", skipped, canceled, scheduled, waiting). cairn does not ask GitLab for its log.
- A job log: main reads it (at most the last 20 MB), turns it into plain lines without colour codes and section marks (red and green stay as a tone), and sends the last 500 lines. "Show 500 earlier lines (N more)" adds the page before, from the same read; the line on top stays in place. Each line is a React text node: HTML in a log shows as text.
- "Pipeline failed" in the status bar opens the Pipelines tab instead of GitLab.
- GitLab reads in `src/main/gitlab.ts`: pipelines of a merge request, one pipeline (duration), jobs of a pipeline, trace of a job, diff of a commit; commits now carry `author_name`. Paging of a log in `src/main/logs.ts`. Five read-only preload calls: `commitList`, `commitChanges`, `pipelines`, `pipeline`, `jobLog`. Nothing writes.
- Rules in `src/shared/pipelines.ts` (words, looks, stages, `notRun`, `readLog`, `logSlice`, `countLine`, `dayOf`) with 12 unit tests; `src/main/logs.test.ts` (2 tests).
- Fake GitLab: the new routes, and `fifteenPipelines(state, lines)` (15 pipelines as on the build page, review-app manual, a unit log of 10,000 lines).
- Window tests `tests/commits-and-pipelines.spec.ts` (6). Feature map: 6 rows and `features/commits-and-pipelines.md`. Openspec change `openspec/changes/commits-and-pipelines/`.

### GitLab calls checked

Against the GitLab REST docs and `src/main/gitlab.ts` (links in the change's design.md): `GET projects/:id/merge_requests/:iid/pipelines` (no duration, no stages), `GET projects/:id/pipelines/:id` (duration), `GET projects/:id/pipelines/:id/jobs` (stage, status, allow_failure, duration, started_at; retried jobs left out by default), `GET projects/:id/jobs/:id/trace` (plain text), `GET projects/:id/repository/commits/:sha/diff`. The check holds; nothing in the package changed because of it. GitLab does not give the order of stages: cairn takes the order of the first job id per stage.

### Where the plan was wrong

- The design has "Retry failed jobs" and "Show changes". Retry writes, and the package is read only (D5 does not list it), so it is "Open in GitLab". "Show changes" needs a view of one commit that cairn does not have; it opens the commit in GitLab. The files under a commit do open in cairn.
- "Points to" a file from a job log is package 12 (skipped). Not built.
- Two unarchived specs now disagree with the app: `openspec/changes/merge-request-header` scenario "Counts" says "no Commits or Pipelines tab shows", and `openspec/changes/app-frame` scenario "Failed pipeline" says "Pipeline failed" opens the pipelines in GitLab. I did not edit those changes; the requirements "Tabs for commits and pipelines" and "Failed pipeline in the status bar" of this change take their place. Fix the two older scenarios when they are archived.

### What I decided myself

- The first 50 pipelines get their details (two calls each, at most six at once). Older ones show without stage icons and duration.
- The tab counts load on open, in the background, like "since your review": the commit list per version, the pipelines per version and per state of the newest pipeline. Offline, the tab says what failed, with Try again (a refresh of the review when the whole review is offline).
- A job the user chooses scrolls into view; the job that opens with the tab leaves the pipeline on top.
- Without a failed or running job nothing is open: "Every job passed. Choose a job to read its log."
- After comparing with the rendered design screenshots: commits column 700 px, pipelines 920 px, black page, no box around commits, log text 14 px, "All pipelines" 18 px.
- Changed tests (behaviour changed, nothing weakened): `merge-request-header.spec.ts` "Counts" now expects four tabs ("Commits 1", "Pipelines 0"); `frame.spec.ts` and `review.spec.ts` "Failed pipeline" expect the Pipelines tab instead of a GitLab link.

### Sections 5 rows

None of the rows of BUILD.md section 5 belong to this package. Its own failure case ("GitLab does not answer" for the pipelines) has the window test "GitLab does not answer: the tab says so, and Try again shows the pipelines".

### Checks that ran here

- `./check --quick`: whitespace, links, design, `openspec validate --all --strict`, types, rule tests: all passed.
- `tests/commits-and-pipelines.spec.ts` alone: 6 passed (twice; once before and once after the last CSS change).
- Full `./check` run 1 (before the CSS change): every step before `npm run test:app` passed; `npm run test:app` 309 passed, 12 failed, 21 skipped. All 12 on the baseline list (`app.spec.ts` 674 and 1031 are baseline 661 and 1018, moved by package 4).
- Full `./check` run 2 (final code, the commit): every step before `npm run test:app` passed (whitespace, links, design, openspec validate, types, rule tests 537 passed / 5 skipped). `npm run test:app`: 309 passed, 12 failed, 21 skipped. All 12 failures are on the baseline list (same 12 as run 1). No flaky test outside the list. Log: `proof/commits-and-pipelines/check.log`.
- Longest task while the 10,000-line log opened: 0 ms (PerformanceObserver longtask).

### What is left

- No "Show changes" of one commit in cairn; no Retry or Run of a job.
- A running job's log does not follow; choosing the job again reads it.
- Bridge jobs and child pipelines are not shown.
- Light and Lavender not looked at.
- Full `./check` again on the branch, after merging with package 11 (three small conflicts, both sides kept): every step before the window tests passed; `npm run test:app`: 320 passed, 12 failed, 21 skipped. All 12 failures are on the baseline list.

## Package 8: `conversation-restyle`

Commit: see the report of this package.

### What was built

- The conversation (`src/renderer/Conversation.tsx`, new `conversation.css`): two columns. Left the description as a page ("Sam opened this …", 16/1.6, at most 76 characters wide, headings 18 px, no card), then threads in files, comments on gone files and Comments, on cards in `bg-bar`. Right a side column (320 to 380 px) with the reading order card and the new Checks card. The conversation page has `bg`, not `bg-bar`.
- A pending comment's "Pending" label is `accent` in the conversation and in Finish review.
- The Checks card (`src/renderer/Checks.tsx`): "Ready to merge" or "Not ready to merge" with one reason, and when open the lines Pipeline, Approvals, Threads, Branch and Draft, each with an icon and a word. It is a `<details>` that folds; folded, the head and the reason stay. The fold is remembered while cairn runs. Not shown for merged or closed merge requests, or for a stored snapshot without merge facts. No Merge button.
- The rule `src/shared/checks.ts` (`verdictOf`, `summaryOf`, `checksOf`) with `checks.test.ts` (7 tests).
- Main: the snapshot has a new optional field `merge` (`MergeFacts`: `detailed_merge_status`, `has_conflicts`, `blocking_discussions_resolved`, and the approvals `approvals_required`, `approvals_left`, `approved_by`). The approvals answer was already asked for; its promise is now shared by `standing()` and the card. No new GitLab request. `take()` in `Review.tsx` carries `merge` to a newer version, like the threads.
- Finish review (`Finish.tsx`): still `popover="auto"` with id `finish`, now in the middle of the window (520 px, 96 px from the top) over a `::backdrop` of `bg` at 60%. Head "Finish review" with Close, then "N pending comments, only you can see them", the facts line, the list, the summary, and an amber warning "N files not viewed yet" whenever files are not viewed. Buttons 36 px.
- Comments not sent: in the dialog a state card (icon, "1 of 3 comments was not sent", the reason, "It is still pending. The others are sent.", Try again / Approve anyway). In the conversation a state card "1 comment was not sent" with the reason, links to each comment and "Open Finish review".
- `tests/fake-gitlab.ts`: the approvals answer has `approvals_required` and `approvals_left` (optional `required` in the fake state).
- Window tests `tests/conversation.spec.ts` (3 tests). Feature map rows "Conversation", "Checks card", "Comments not sent" and page `features/conversation.md`. The openspec change `openspec/changes/conversation-restyle/` (capability `conversation`).

### Section 5 rows

- "One of several comments not sent" (Finish review dialog and conversation): `tests/conversation.spec.ts` "One of several comments not sent: the sent ones leave the pending list, the rest stay, and Try again sends no second copy". Three comments, GitLab refuses one: two leave the pending list, one stays, in the dialog and in the conversation; Try again sends it once (each body in GitLab exactly once, no drafts left). This is also the "Done when" of the package. The main-process side was already covered by `src/main/reviews.test.ts` "One comment is refused".
- "Not mergeable: draft, behind, conflict, pipeline running, approvals missing" (Checks card): `tests/conversation.spec.ts` "Not mergeable: …: one reason in the order of RULES.md". All five at once, then solved one by one; each step shows exactly one reason (conflict, behind, approvals, running, draft, then Ready to merge), then fold, and merged hides the card. The order itself: `src/shared/checks.test.ts` "Not mergeable: one reason, in the order of RULES.md".

### Where the plan was wrong

- "The sent ones leave the pending list one by one": GitLab publishes all drafts in one call (`bulk_publish`) and does not say which it refused. cairn does not send them one at a time (that would change the tested "no second copy" logic). The list shows the outcome per comment: the sent ones are gone, the refused ones stay.
- RULES.md has no place for "behind". I put it right after Conflict (both are about the branch).
- The design conversation has no file list on the left. The rail stays on the conversation: many tests open a file from it right after opening, and the rail is package 5's.
- The design's "noor pushed 4 commits · All commits", the "Pipeline #10482 · all pipelines" link and the always-open "Add a comment" field were not built: Commits and Pipelines are package 10, and "Write a comment" is used by many flows.

### What I decided myself

- The Checks card starts open, as drawn. The icon of the head follows the States artboard: red for pipeline failed and conflict, amber for behind, approvals and threads, grey for running and draft.
- The merge status is not in the mark of a look: GitLab moves it between `checking` and a value on reads, which would make every look fetch everything. Refresh always reads it.
- Without `detailed_merge_status` (or `unchecked`/`checking`) the card says "Checking if it can be merged". The fake GitLab gives no status by default, so most window tests see that.
- In the conversation, the not-sent card opens Finish review instead of trying again itself: trying again also sends the decision, which belongs in the dialog.
- The backdrop is `bg` at 60% (a token), not raw black. In Light that is a white wash.
- The author avatar stays before "Sam opened this" (the design has none): `app.spec.ts` "Open the app" checks white text on the first `.avatar` of the conversation. Run 1 without it failed that test.
- The facts line ("1 of 3 viewed · 1 open thread · Pipeline failed") stays in the dialog: a scenario of `finishing-a-review` needs it.
- `tests/review.spec.ts` "Approve with unread files" now checks "3 files not viewed yet" instead of "You did not view 3 of 3 files. You can still approve." (same meaning).
- The conversation rules moved from `style.css` to `conversation.css`, so parallel packages do not conflict in `style.css`.

### Checks that ran here

- `./check --quick`: whitespace, links, design (contrast and tokens), `openspec validate --all --strict`, types, rule tests (530 passed, 5 skipped). All passed.
- `tests/conversation.spec.ts` alone: 3 passed, several times.
- Full `./check` run 1 under the virtual screen: every step before `npm run test:app` passed. `npm run test:app`: 305 passed, 13 failed, 21 skipped. 12 failures were the baseline list. The 13th, `app.spec.ts` "Open the app: Black colours, …", was mine: it reads the first `.avatar` of the conversation, and I had removed the author avatar. Restored; then it passed alone together with the conversation tests (6 passed).
- Full `./check` run 2, the final code: every step before `npm run test:app` passed. `npm run test:app`: 306 passed, 12 failed, 21 skipped. All 12 failures are in the baseline list (app.spec lines moved by 13, as in the earlier packages). The error of `watch.spec.ts` "While the user reads … in the conversation" is the same as in `base.log` (256.89 px moved). Three baseline tests passed: `code.spec.ts` "Show lines above, Inline", "Drag over the numbers 36 to 44" and `watch.spec.ts` "While the user types". Log: `proof/conversation-restyle/check.log` (run 1: `check-run1.log`).
- Screenshots (oled, 1440 x 900) from the window tests, compared with the rendered design `proof/design/conversation.png` and `states.png`.

### What is left

- Package 9 (merge): `snapshot.merge` has the merge facts and `verdictOf()` says ready or the one reason; put Merge / Merge when ready in the Checks card (`ChecksCard` in `Checks.tsx`). The sentence "Your merge request. Waiting for the reviewers." of package 4 can now use `verdictOf()`. The mark does not include the merge status; Merge must ask GitLab fresh anyway.
- Package 10: the "All commits" line and the "all pipelines" link of the design go in the conversation.
- Light and Lavender were not looked at (no theme switch yet, package 11).

- Taken onto this branch by cherry-pick (it was built on a work-in-progress base of package 4), together with package 5; see the combined check below.

## Package 5: `file-list`

Commit: see the report of this package.

### What was built

- The reading order as a trail of stones (`src/renderer/FileList.tsx`, `src/renderer/file-list.css`). Each row: a stone, the number, the name on line one, and on line two the first reason, or the folder when there is no reason. "high" (amber) and "skip" (muted) stand on the right, with the open threads.
- Stones: filled (`accent`) when viewed, a ring with a halo for the open file, an amber edge for high, a dotted edge for skip. One state per stone: open, then viewed, then skip, then high. A 2 px line joins the stones of one group; between two viewed files it is `accent`.
- Names are cut in the middle at 30 characters (`cutMiddle()` of package 4), folders at the start at 34 ("…ernal/delivery/workers/background"). A reason takes two lines at most, one under 1100 px.
- A tooltip of its own (`role="tooltip"`, tied with `aria-describedby`): the full path and every reason. It shows on hover and on keyboard focus (`:focus-visible`), not after a mouse click. The pointer can move onto it to select text. Escape closes it; scrolling the list closes it. `position: fixed`, so the scrolling list does not cut it off; near the bottom of the window it stands above the row.
- The head: Reading order / File tree as one `.seg` switch, Hide on the right, "N of M viewed" and "N high" (amber) below.
- The list is 360 px (`size-file-list`); under 1100 px 280 px (D6). Under 1200 px it stays hidden until the user shows it, as today.
- The rule `src/shared/file-row.ts` (`fileRow()`, `cutStart()`, `walked()`) with `src/shared/file-row.test.ts` (7 tests).
- A state card (`StateCard` in `src/renderer/ReadingOrder.tsx`, class `state-card`): icon, what happened, what the user can do, as on the States artboard.
- Window tests `tests/file-list.spec.ts` (5 tests) with two new fixtures inside the file: the 9-file webhook sample with a v1 order (6 named, 3 not) and the long-path sample of the artboard. Feature map row "File list" (last row) and page `features/file-list.md`. The openspec change `openspec/changes/file-list/`.

### States and failures (BUILD.md section 5), with their tests

- "Reading order written for an older commit": a warning card above the rows, "This order was written for `1a954628`" / "There is 1 newer commit, so it can be out of date." The order still shows. With the list hidden the card stands above the file (as the old banner did). Test: `tests/file-list.spec.ts` "Order written for an older commit: a card above the list, and the order still shows". The older tests `reading-order.spec.ts` "New commit after the block" and "Commit is gone after a rebase" read the new words.
- "No reading order": an info card above the rows, "No reading order in the description" / "Files are in cairn's order: OpenSpec first, then by path. Your coding agent can add a reading order." Its button "Get the skill" opens `https://github.com/bad33ndj3/cairn/tree/main/skills/reading-order` in the browser. Test: `tests/file-list.spec.ts` "No reading order: cairn order with folders, and a card that leads to the skill" (checks the URL handed to `shell.openExternal`).

### Where the plan was wrong

- BUILD.md section 5 says "GitLab order" when there is no reading order. cairn already makes its own order then (OpenSpec first, then by path: `reading-order` requirement "Order without a block"), and many tests rely on it. I kept it; the card says what the order is.
- Settings does not exist on this branch (package 11 runs beside this one), so the card cannot say "Open settings". It opens the skill where it lives today, on GitHub. Package 11 should point this button at the skill in Settings (`skillPage` and `NoOrder` in `ReadingOrder.tsx`).
- In v1 every named file has a reason, so a file with a level but no reason (as on the artboard: `0031_dead_webhooks.sql` high, `go.sum` skip) cannot exist. The test sample names six files (with short reasons) and leaves three out.
- The lean artboard draws one trail without group headings. The app keeps its two groups ("Reading order" and "Not in the reading order, not explained", or "OpenSpec" and "Other files" in cairn's order); each group is its own trail. Package 6 names "Not in the reading order" as a group too.

### What I decided myself

- Medium and low have no word in the row, as drawn. The open file still shows its level above the page. `reading-order.spec.ts` "Block with steps…" now reads `.file .risk` (`high, high, skip`) instead of `.file .level` (`high, high, low, skip`).
- A reason is cut at two lines (the artboard lets it wrap without limit, but a reason can be 1000 characters).
- Rows lost their `title`: the browser's tooltip does not show on focus, and two tooltips on hover would be noise. Rows carry `data-path`; `offline.spec.ts` (2 places) and `reading-order.spec.ts` "Switch to the tree…" find rows by `data-path` now.
- "not explained" stays in the row for screen readers only (the group heading says it on screen).
- "deleted" and "renamed" show as a muted word on the right; "new" does not (common, takes room from the name, the page says it).
- The halo of the current stone is `var(--space-4)` wide, not 3 px: `scripts/design.mjs` asks for a token in `box-shadow`.
- The segmented buttons in the list have 8 px side padding, so the switch and Hide fit on one line at 280 px.
- Line two and the risk word have the size of the name (not small), as on the rendered design. A file in the top folder says "repository root" (the design's words; the old list said "top folder").
- The tooltip stands in `document.body` through a portal, outside `#root`, so find on page (which watches `#root`) does not react to it.
- The file tree is not touched (not drawn). Its rows keep the old look, through the old `facts()` in `Review.tsx`, now for the tree only.
- `app.spec.ts` "a wrong link keeps the text…" reads the row names with `.rail .file .name` instead of `.file .file-name > span:first-child` (the markup changed, not the meaning).
- `search-anything.spec.ts` "From Cmd+K to a word in another file, and through its matches" failed alone twice after my change: its helper `now()` read a find highlight whose text node the diff had just drawn again (`isConnected` false) and threw. When the helper skips such ranges and polls again, the bar paints the new match and the test passes (alone twice). The helper now skips disconnected ranges; what it checks did not change. The baseline failures `search-anything.spec.ts` "a line of a deleted file…" and `search.spec.ts` "Open the bar from a line…" show the same TypeError, so this helper may help there too.
- `reading-order.spec.ts` "every file of the sample opens in the tree with only the keyboard" presses Tab once more: the card "No reading order" adds a button between Hide and the tree.

### Checks that ran here

- `./check --quick`: whitespace, links, design, `openspec validate --all --strict`, types, rule tests (35 files, 530 passed, 5 skipped).
- `tests/file-list.spec.ts` alone: 5 passed.
- Full `./check` run 1: every step before `npm run test:app` passed; `npm run test:app`: 306 passed, 14 failed, 21 skipped. 12 failures in the baseline list. Two were mine: `app.spec.ts` "a wrong link keeps the text…" (old selector, fixed) and `search-anything.spec.ts` "From Cmd+K to a word…" (see above, fixed; alone twice passed).
- Full `./check` run 2: every step before `npm run test:app` passed; `npm run test:app`: 309 passed, 11 failed, 21 skipped. All 11 in the baseline list. One of them, `reading-order.spec.ts` "Large merge request in the tree…", failed in a new way (it looked for `.segments button`, gone with the `.seg` switch). The selector is now `.rail-head .seg button`; alone it fails as in `base.log` (2034 ms against < 100, base 2032 ms). I also removed the unused `.segments` rules from `reading-order.css`.
- Full `./check` run 3: FILLED IN BELOW.
- Compared with the rendered design (`proof/design/code.png`, and `sample=long` rendered into `proof/file-list/design-code-long.png`): same stones, trail, cuts ("worker_with_exp…er_handling.go", "…ernal/delivery/workers/background"), risk words and head. Differences: the design draws one trail without group headings, a quiet Hide without border, and reasons that wrap without limit.
- Full `./check` under the virtual screen: FILLED IN BELOW.

### What is left

- The file tree in the new look (not drawn).
- Steps, "Show N more" and the file filter: package 6. `FileList` takes `groups`; steps can become groups with a heading that folds.
- "Get the skill" should go to Settings once package 11 is in.
- Light and Lavender were not looked at (no theme switch yet, package 11).
- The scenario "Test file" of `reading-order` (own colour for test files, token `file-test`) is still not built; not in this package.

- Taken onto this branch by cherry-pick, after package 8. Conflicts only in the feature map list and the CSS imports of `main.tsx`: both sides kept.

## Packages 8 and 5 on the branch, and the follow-up

- Full `./check` after the cherry-picks of packages 8 and 5: every step before the window tests passed; `npm run test:app`: 328 passed, 12 failed, 21 skipped. 11 failures are on the baseline list. One was real: `commits-and-pipelines.spec.ts` "Commits by day" looked for the `title` of the current file row, and package 5 moved the path to `data-path` (the tooltip is now its own element). The test now reads `data-path`: the same fact, the new attribute. The file passes alone (6 of 6); a new full run follows before the push.
- Package 9 `merge` is parked on branch `build/merge`, unfinished. Packages 6 and 7 were not started. Everything that is left is in `openspec/changes/ui-overhaul-follow-up` (the proxy and T3 refused to open a GitHub issue).

## Astra's review fixes, and the final check

- Astra (Codex, gpt-6.3-astra) reviewed the branch at 2d38db5: 4 must-fix and 7 should-fix findings, no rule breaks, no weakened tests. Astra fixed all 11 in 14 commits (`19e9a1a` to `020e808`), validated with `./check --quick` and the window tests it touched. The findings and their ticks are in group 4 of `openspec/changes/ui-overhaul-follow-up/tasks.md`.
- Final full `./check` at `020e808`: every step before the window tests passed; `npm run test:app`: 337 passed, 11 failed, 21 skipped. All 11 failures are on the baseline list (they fail on main under Linux with Xvfb). No new failure.
- Then main was merged in, for the manual `Disk image` workflow (PR #31); that merge adds only `.github/workflows/dmg.yml`.

## Finish and second design review

- Each implementation commit passed `./check --quick` plus focused fake-GitLab windows. Merge f2991d9 (6) checks the confirmed head and target. File steps 47c0091 (8) use v2 headings with a shared reason and keep v1. Reading afbab30 (9) themes the sheet, diagram and diff.
- Conversation e1aa7f3 (8) keeps tree access in the right trail. States 4bf0555 (10) shares error cards. Home 330e113 (10, then 9) uses one band field and verifies stored progress and risk. Settings 35884e7 (4) also adjusts commits and pipelines.
- One full Linux `./check` at 35884e7 passed all earlier steps, including 580 rules with 5 skipped. Windows had 353 passed, 13 failed, 21 skipped. Eleven matched baseline assertions in app (679, 1036), code (620, 662), login (40), reading-order (886), return (155), search-anything (134), search (111, 468) and watch (162).
- Both new failures reproduced twice. Reading f6a8740 fixed connector movement beside long comments and checked 14 px code at Normal and 18 px at Larger per the design. All 10 focused windows passed afterward. No second full run.
- Round 2 covered changed screens in Black plus Home in Light and Lavender at 1440 × 900. Owner follow-up covers macOS, design token notes and proxy routes.
- macOS follow-up on PR #30 targets wheel input inside the visible reader and trims control padding at 280 px. The buttons stayed together with wider lettering.
- A late Markdown heading leaves focus in the tree. When notes grow past the text, the document gains just enough space to keep the active field at its height.
- Quick check and all four targeted cases passed on Linux, including a separate delayed-heading run. Four window specs had 95 passes and three baseline failures (code layout, large tree timing, selection on refresh).
