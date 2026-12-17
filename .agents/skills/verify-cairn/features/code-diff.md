# Code diff

## Sub-features

Read two columns or one, inspect changed words and navigate changes.

## How to get to it (user POV)

Choose send.ts in the code sample. Switch from Side by side to Inline. Open other.ts and restart.

## Driving it with Playwright

Use `files` and `open(page)` from [code tests](../../../../tests/code.spec.ts). Check `aria-pressed` and the list named Changes after switching file and reopening. Run `npm run test:app -- tests/code.spec.ts -g "Narrow window|Changed line:|Side by side:"` too. Check 1 and 8 on line 34, wrap on line 36, and use n to move focus to the next change.

## Gotchas

Use a 1440 pixel window to start with two columns. At 1000 pixels Inline is the default. Lines live inside a shadow root. Use the existing `line` helper.
