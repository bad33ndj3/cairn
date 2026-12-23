# Compare a spec

## Sub-features

Compare each requirement to the current spec. Inspect old words or show all changes.

## How to get to it (user POV)

Open the pickup review and choose pickup-points/spec.md. Use the bar next to the changed waiting period.

## Driving it with Playwright

Use `openSpec()` in [the page tests](../../../../tests/app.spec.ts). Find the row containing “After that, the parcel goes back”. Click its button named Show the old text. Expect `del` to read 7 and `ins` to read 14. For the page switch, run `npm run test:app -- tests/app.spec.ts -g "changes in the margin"` and check Show old text both ways.

## Gotchas

The parcel sample has a direct edit. The pickup comparison needs `specChange` and `repository` from [the spec sample](../../../../tests/spec-sample.ts). A bar opened individually stays open when the page switch goes off.
