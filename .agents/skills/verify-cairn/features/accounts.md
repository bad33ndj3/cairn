# Accounts

## Sub-features

A login and a folder for each account on gitlab.com, the name in the band, the choice of the list, the name beside everything that sends, who can open a link, removing everything of an account, and an owner for what an older cairn stored.

## How to get to it (user POV)

Go to Settings and choose "Add another account". Copy the address, open it in a private window, and sign in there as the other user. Now the band has your picture and name at the right end, on every screen. On the start screen and in Settings it is a button: its menu has a check mark at the chosen account. Pick the other account, and the list, the recent list and the search are of that account. In a merge request the name only says as whom you read. "Finish review", Merge and each field for a comment say as whom they send. Open a link that this account cannot read: cairn says which other account can. In Settings, "Remove everything of this account" asks first, and then its row is gone.

## Driving it with Playwright

Run `npm run test:app -- tests/choose-account.spec.ts` for two accounts that are signed in together, and `tests/accounts.spec.ts` for signing out as one and in as the other. Set `oauth.browser` to the user who is signed in to GitLab in the browser. `add()` in the [choice tests](../../../../tests/choose-account.spec.ts) adds an account from Settings. The name is `.band .account-name`. Its menu is the `group` "Accounts", and a row in Settings is the `group` "@robin". `state.closed` in the fake GitLab hides a project from one user. Compare each write in the fake GitLab by `user`.

Run `npm run test:app -- tests/remove-account.spec.ts` for removing an account. It looks for the words in every file of the data folder. The stops halfway are in `npx vitest run src/main/accounts.test.ts -t 'Remove everything'`, which needs no window.

For data of an older cairn, run `npx vitest run src/main/old-data.test.ts`. It needs no window. The [old data tests](../../../../src/main/old-data.test.ts) start from what the real code of 0.3.2 stored for two users. The [address test](../../../../tests/address.spec.ts) tries to load the page from the text of a merge request.

## Gotchas

With one account there is no name in the band and none beside a button, so a test must add the second one first. An account that the user signed out shows only in Settings. A merge request stays with the account that opened it, so going back can change the name in the band. The first request after an update can be refused, because cairn first sorts what is stored. The window then starts again by itself. The first account is in the data folder itself, and the others are in `accounts/`. Never copy a real data folder into a test.
