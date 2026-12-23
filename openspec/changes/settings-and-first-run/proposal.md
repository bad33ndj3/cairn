# Proposal

## Why

cairn has three themes since `tokens-three-themes`, but nothing can choose one: every screen is Black. The text cannot grow, and the overview shows every project of the user with no way to leave one out. A new user sees a start screen with a link field and a sign-in line at the bottom, with no word on what cairn does with the login. The build design draws a settings page and a first step that connects to GitLab.

## What Changes

- A settings page, opened with "Settings" in the band next to "Merge requests". Both show outside a merge request.
- Theme: three cards, Black, Light and Lavender, each with a small preview of a diff in its own colours. A choice applies at once and stays after a restart. A stored id that cairn does not know, such as the old `dark`, gives Black (`oled`).
- Text size: Normal, Large and Larger, for all text, also code and comments, with an example sentence. It applies at once and stays after a restart.
- Open files in (Reading order or File tree) and Code changes (Side by side or Inline). They are the choices the review already keeps; the page shows and changes the same ones.
- Accounts: the GitLab row says how cairn signs in (its own login in the browser) and has "Check connection". The GitHub row of the design ("Not available yet") is left out (BUILD.md section 6).
- Projects: every project of the last list with the number of open merge requests and a checkbox. A project that is turned off leaves the list at the next check. The choice is stored in the local database.
- Reading order from your agent: says that cairn uses no AI, and "Copy skill" copies the skill text.
- First run, step 1: when nobody is signed in, the start screen opens with a card "Connect to GitLab" that says what cairn does with the login, and the "Sign in with GitLab" button. The link field and Recently opened stay below it, as today.
- D4 checked: cairn signs in with its own OAuth login in the browser (`src/main/oauth.ts`). It does not use glab. The design's glab sentences are corrected to that.

This change is ready when:

- a theme or text size change applies without a restart, and is the same after a restart;
- an unknown stored theme id gives `oled`;
- a project that is turned off has no rows after the next check, and comes back when turned on;
- `./check` passes, apart from the window tests that fail on main under the virtual screen.

Not in this change:

- First run steps 2 to 4 (projects, theme, first merge request). They are not drawn. After step 1 the start screen works as today.
- The step counter "Step 1 of 4" and "Use another GitLab": there are no further steps, and cairn talks to gitlab.com only.
- The design parts with `lean="0"`: a search field above the projects and "Only show merge requests where I am reviewer or author", and the theme button in the status bar.
- Projects that have no open merge request for the user. They are not in the list of GitLab that cairn reads.
- "No reviewer yet" (it needs projects the user does not review in).

## Capabilities

### New Capabilities

- `settings-page`: theme, text size, file list, code layout, account, projects and the skill on one page.
- `first-run`: the first step for a user who is not signed in.

### Modified Capabilities

None. The `appearance` spec of `read-merge-request` and the "Nothing stored" scenario of `tokens-three-themes` now say that the theme can be chosen; the "Turn off a project" scenario of `merge-request-overview` follows this change.

## Impact

- `design/tokens.json` gets the three text sizes; `scripts/build.mjs` makes every text size and the code line height grow with them.
- New rule file `src/shared/settings.ts` with unit tests: theme and size ids, the fallback, the project list.
- Main: a `setting` table in the store; `projects()`, `chooseProject()` and `checkConnection()`; `overview()` leaves out turned-off projects.
- Renderer: `Settings.tsx`, `settings.css`, `look.ts` (applies theme and size), the band navigation, the first run card in `Start.tsx`. Diagrams and code colours follow the theme.
- Theme and text size live in the window's local storage, as the layout and file list choices already do. No new dependency, no new GitLab call except `user` for "Check connection".

## Open Questions

- Should a project that is turned off still show merge requests where the user is a reviewer? Advice: no. Every merge request in the list is one where the user is reviewer or author, so that exception would make the switch do nothing.
- Should the first run card come back after signing out? Advice: yes. It is the signed-out start screen; it says the same things a returning user needs.
