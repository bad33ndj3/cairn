# Pinned requirement

## Sub-features

Pin a sentence, a requirement or a whole scenario. Read it above the code. Go to its place and back. See what happened to it after a push.

## How to get to it (user POV)

Open a spec. Click a line of a scenario and press p, or select words and choose the pin button in the margin. Open a file of code. The text stands below the name of the file. Press p to go to its place, and b to go back.

## Driving it with Playwright

Use [the tests](../../../../tests/pinned-requirement.spec.ts). The strip is `getByRole('region', { name: /^Pinned text/ })`. Pinned blocks in the spec have the class `pinned`. For a newer version use `fake.push('second', files)`, then Refresh and Show the newer version.

## Gotchas

The strip is only on pages of code. A link to the spec name is missing when the file is gone. After a rebase of a changed file, cairn says that it does not know until the file is opened. The app reads the next file ahead, so a request for the spec in the log does not come from the pin.
