# Design

## Start with the existing app

Keep the npm lockfile, Vitest rules, Playwright tests and fake GitLab.
Setup installs local OpenSpec and downloads Electron before going offline.
The quick check discovers tests without opening a window. The full check
adds the existing app build and tests. Compare the generated reading-order
script in the output folder so a check cannot overwrite someone's edits.

## Separate runs

Use a private temporary parent per test run and a fresh profile per review.
Reuse that profile only for its restart. Only local sign-in uses a free
callback port. The production callback stays fixed. Intercept the clipboard,
browser, and outside fetches at the desktop boundary. Keep real storage and
the real app controls.

Base the nine reading stops on the parcel sample. Keep the image as a
repository asset and include a long page and wrapped code. Use scrollable
files so there is room to compensate for the offline banner. The app now
supports writing. The offline review permits only GET. Separate tests check
writes requested through the window against the fake.

## Proof and cost

Keep [Playwright](https://playwright.dev/docs/test-reporters) evidence outside
the temporary parent. Resolve scenarios by capability and name so archiving
does not break the map. Only dark is available in the app. Check token values
for all themes and use the normal text color on highlighted code words.

Run one job per update. Drafts get Linux quick checks. Ready changes and
manual runs get macOS, where the full command runs quick checks first.
Use [concurrency](https://docs.github.com/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency)
to cancel old runs. To check a draft in full, run Check on its branch from
Actions after the workflow is on the default branch. The repository owner
can require the full job before merge.
