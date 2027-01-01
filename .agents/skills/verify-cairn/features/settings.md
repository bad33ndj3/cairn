# Settings

## Sub-features

The settings page: Theme (Lavender, Black, Light cards with a small diff preview), Text size (Normal, Large, Larger with an example sentence), Open files in, Code changes, Accounts with Check connection, Sign out, "Remove everything of this account" and "Add another account", Projects with a switch per project, "Copy skill", Experimental with the switch "Tabs for merge requests" ([tabs](tabs.md)), and Version: the tag of a release, or the commit of any other build. The first run card "Connect to GitLab" on the signed-out start screen.

## How to get to it (user POV)

Start cairn and choose Settings in the band. Pick Light: every screen changes at once. Pick Larger: all text grows. Turn off a project and go back to Merge requests: its rows leave at the next check. Sign out is only here, in the row of the account. The button below it removes everything of that account, after a question. Start signed out to see the first run card; sign in from it and the list shows.

## Driving it with Playwright

The page is `main.settings`; each part is a `region` named after its heading (`Theme`, `Text size`, `Projects`…). A row in Accounts is a `group` named `@robin`; `signOut()` in `tests/app.ts` uses it. Theme cards are buttons whose name starts with the theme name, with `aria-pressed`. The band's places are buttons "Merge requests" and "Settings" with `aria-current="page"`. Read the look from `document.documentElement.dataset.theme` and `.text`; theme and size sit in local storage under `theme` and `textSize`. Projects are checkboxes named `parcels/api 4 open`; use the `fifty()` fake and wait for 50 `.overview .mr-row` before opening Settings. The first run card is the `region` "Connect to GitLab"; start with `{ signedOut: true }`.

## Gotchas

Projects only list what the last overview saw, so open Settings after the list arrived. The text size multiplies every text token and `leading-code`; control heights stay, so a test of row heights still sees 48 px. In a merge request the band shows the way back instead of the places. A banner that asks to sign in again hides the first run card, so there is one "Sign in with GitLab" button at a time.
