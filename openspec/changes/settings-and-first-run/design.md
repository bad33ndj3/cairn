# Design

## Context

- The review keeps two choices in the window's local storage: `layout` (`split` or `unified`, `CodeFile.tsx`) and `fileList` (`order` or `tree`, `Review.tsx`).
- `scripts/build.mjs` writes one `[data-theme="<id>"]` block per theme into `tokens.css`. `:root` holds the `oled` colours. Text sizes are pixel tokens.
- `overview()` in `src/main/overview.ts` reads the merge requests where the user is a reviewer or the author.
- Sign-in (D4 of BUILD.md): `src/main/oauth.ts` runs cairn's own OAuth login with PKCE in the browser and stores the token sealed in the user data folder. `openspec/config.yaml` and the change `remove-glab` say the same. glab is not used.

## Decisions

### 1. Theme and text size in local storage

Both are choices of this window, like `layout` and `fileList`. Local storage is read before the first paint, so cairn never flashes Black before Light. `look.ts` sets `data-theme` and `data-text` on `<html>`; the token blocks do the rest. `themeOf()` and `textSizeOf()` in `src/shared/settings.ts` turn a stored value into a known id and fall back to `oled` and `normal`.

### 2. Text size scales the tokens

`design/tokens.json` lists the sizes (`textSize.sizes`: normal 1, large 16/14, larger 18/14, the steps of the design). `build.mjs` writes every `fontSize` token and `leading-code` as `calc(<px> * var(--text-scale))`, and one `[data-text="<id>"]` block per size. Control heights stay, so the layout keeps its grid. Zoom was not used: it would also grow widths, and it would fight the View menu's own zoom.

### 3. Diagrams and code colours follow the theme

The code diff reads its syntax colours once per theme name. The theme is now registered per id (`cairn-oled`, `cairn-light`, `cairn-lavender`), so a diff that opens after a switch reads the new colours. Diagrams are kept per source; the key now includes the theme, and Mermaid's dark mode is off for Light.

### 4. Projects in the local database

A `setting` table (`name`, `value`) in `cairn.db`. `projects` holds the projects of the last list with their counts and the projects that are off. `overview()` stores the counts of every project it saw and leaves out the ones that are off; `projects()` gives the list for the page, off ones included so they can come back. The list is all that cairn knows: GitLab's list of merge requests has no projects without one.

### 5. First run is the signed-out start screen

Every window test starts in a new folder and signs in from the start screen, so a separate first-run screen would stand in front of all of them. The card replaces the heading, the tagline and the sign-in line of the signed-out start screen. The link field and Recently opened stay, because offline reading and "a link to another server" need them without a login.

The design's text is corrected for D4: no "already signed in with glab", no "Use this login". The card says cairn opens the browser, and that cairn never sees the password.

### 6. Check connection

`checkConnection()` forgets the remembered user and asks GitLab for `user` again (GitLab: [Get the current user](https://docs.gitlab.com/api/users/#get-the-current-user)). It answers the user's name, or a problem with the same words as elsewhere.
