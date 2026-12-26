# Accounts

## Sub-features

A login and a folder for each account on gitlab.com, and an owner for what an older cairn stored.

## How to get to it (user POV)

Sign out, and sign in with the browser as another user. The recent list, texts, viewed files and code of the first user are gone from the screen. They come back when that user signs in again. There is no choice of account on the screen yet.

## Driving it with Playwright

Run `npm run test:app -- tests/accounts.spec.ts`. The [account tests](../../../../tests/accounts.spec.ts) set `oauth.browser` to the user who is signed in to GitLab in the browser, and then sign in. Compare each write in the fake GitLab by `user`. For data of an older cairn, run `npx vitest run src/main/old-data.test.ts`. It needs no window. The [old data tests](../../../../src/main/old-data.test.ts) start from what the real code of 0.3.2 stored for two users. The [address test](../../../../tests/address.spec.ts) tries to load the page from the text of a merge request.

## Gotchas

The page starts again after a sign-in as someone else, so wait for the status bar before the next step. The first request after an update can be refused, because cairn first sorts what is stored. The window then starts again by itself. The first account is in the data folder itself, and the others are in `accounts/`. Never copy a real data folder into a test.
