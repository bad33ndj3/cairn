# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes. Window tests go in `tests/settings.spec.ts` and use the fake GitLab with invented data.

## 1. The riskiest part: theme and text size that apply at once and stay

- [x] 1.1 Write `themeOf()`, `textSizeOf()` and the project list in `src/shared/settings.ts`. Verify "Unknown stored theme" and "Unknown stored text size" with `npm run test:rules`.
- [x] 1.2 Text sizes in `design/tokens.json` and `scripts/build.mjs`. Verify "Larger text" and "Text size after a restart" with a window test.
- [x] 1.3 Theme cards. Verify "Pick a theme", "Theme after a restart" and "Unknown stored theme" with a window test.

## 2. The page

- [x] 2.1 Band navigation and the page. Verify "Open settings" and "In a merge request".
- [x] 2.2 Review choices. Verify "Choice made while reading" and "Choice made on the page".
- [x] 2.3 Account. Verify "Check the connection" and "Connection fails".
- [x] 2.4 Projects with the `setting` table. Verify "Turn off a project", "Turn it on again" and "No list yet", also in `src/main/overview.test.ts`.
- [x] 2.5 Copy the skill. Verify "Copy".
- [x] 2.6 Version. Verify "Release" and "Other build" in `src/shared/version.test.ts`, and that the page shows it with a window test.

## 3. First run

- [x] 3.1 The card on the signed-out start screen. Verify "First start", "Signed in", "Login ended" and "Signed out".

## 4. Check in the running app

- [x] 4.1 Feature map row "Settings" with its page.
- [x] 4.2 Screenshots with `verify-cairn` of the settings page in the three themes, Larger text, and the first run card. Verify that nothing overlaps and no text is hard to read.
