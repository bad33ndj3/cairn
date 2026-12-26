# Tasks

Each group is one merge. The safest group goes first. Inside a group, the riskiest task goes first.

Names between quotes are scenarios in `specs/`. All data is invented. Only the fake GitLab, a temporary `CAIRN_USER_DATA` and a temporary keychain are used. Commands that open windows wait for the shared window lock.

## 1. Two users in the fake GitLab (only tests)

- [x] 1.1 Give `tests/fake-oauth.ts` a pair of tokens for each sign-in, and `browser` for who is signed in there. A renewal and a sign-out touch one pair, `end` and `expire` one user. Verify with new tests in `src/main/oauth.test.ts` that renewing one login leaves the other one good, also one of the same user, and that the existing tests in that file pass unchanged.
- [x] 1.2 Let `handle` in `tests/fake-gitlab.ts` take the user from the token of the request, and write that user in the log and with each write. Add projects that are closed for a user (404), and count the limit of requests for each user. Verify with a test that sends as both users, and that a request with the login of the second user is never logged as the first.
- [x] 1.3 Check in the running app: `./check` passes with no change outside `tests/` and `src/main/oauth.test.ts`.

## 2. The account in every call (nothing looks different)

- [x] 2.1 Split `CairnApi` into `AppCalls` and `AccountCalls` with `AccountKey`. Put the calls of an account in one table in `calls.ts`, and look up the account before each of them. Verify "A call without a good account" with a test over all names in that table: no key, an unknown key and `../`, and no request in the fake GitLab.
- [x] 2.2 Move the wiring of one stack from `main.ts` to `accounts.ts`, with one account under the key `first`. Verify that the existing unit tests of `reviews`, `overview`, `gitlab`, `store` and `oauth` pass unchanged.
- [x] 2.3 Add `src/renderer/account.ts` and use it in the screens. Pictures get their account. Verify with a `@ts-expect-error` line in `src/main/accounts.test.ts`, which `npm run types` checks, that a call without an account does not compile, and that `scripts/ratchet.json` does not go up.
- [x] 2.4 Give the account to the test lines that call the API by hand. Verify that no expectation in `tests/` changed: the diff shows only the extra argument.
- [x] 2.5 Check in the running app: "One account" with `./check`, and look at the start screen, a review, Settings and the Merge dialog beside `origin/main`, in three themes and at 700 px. The pictures are the same.

## 3. A login and a folder for each account

- [x] 3.1 Give the first folder its owner and sort the old rows. Verify "Update with one user", "Two users before the update", "Signed out at the update", "Login of someone else at the update", "Keychain that does not answer", "Text without a known owner" and "Stop halfway" in `src/main/old-data.test.ts`, with databases that the code of 0.3.2 and the code right before accounts made, and a stop after each write.
- [x] 3.2 Add `takeFrom` and the user number to `oauth.ts`, and sign in through a loose login. Verify "GitLab does not say who it is", "This account is already here", "The second sign-in fails", "cairn stops during a sign-in", "Both logins are renewed" and "One login ends" in `src/main/oauth.test.ts` and `src/main/accounts.test.ts`.
- [x] 3.3 Share one keeper of the key between the vaults. Verify in `src/main/keychain.test.ts` that two vaults that start without a key make one key, and that both logins can be read after a restart.
- [x] 3.4 Verify "Older version" and "Someone else signed in on the older version" in `src/main/old-data.test.ts`: what this version leaves has the tables, the login fields and the places that the older version uses. Open it once with the code of 0.3.2 itself. Check the rights of new files and folders (0600 and 0700).
- [x] 3.5 Verify "Same merge request with two accounts", "Private code", "Another user name" and "Update without a connection" in `tests/accounts.spec.ts`, by signing out as one user and in as the other. Verify in `tests/address.spec.ts` that the text of a merge request cannot start the page as another account.
- [x] 3.6 Update `login.md` and add `accounts.md` to the feature map. Verify that `./check --quick` passes.
- [x] 3.7 Check in the running app: sign out as @robin with an unsent text, sign in as @robin-home, open the same link, sign out and come back as @robin. The text is only there as @robin. Then run `./check`.

## 4. Add, choose and name an account

- [x] 4.1 Name the account in the status bar, and with two or more accounts in the band and at every place that sends. Verify "One account", "Name that is not known yet", "Comment", "Finish review", "Merge", "Name on every screen", "Not a choice in a merge request", "Narrow window", "Long name", "Login ends while reading" and "Sign in again as someone else", and compare each write in the fake GitLab by user.
- [x] 4.2 Open a link with the account on the screen, and ask who else can. Verify the eight scenarios of "Which account opens a link".
- [x] 4.3 Add "Add another account" with the help and "Copy the address", and one row for each account in Settings, with "Sign out" there instead of in the band. Verify the scenarios of "Add an account" that need the window, "Sign out of one account", "What signing out leaves", "Signing out fails", "Sign out with words" and "Several accounts".
- [x] 4.4 Add the choice of account to the band, and keep the stored lists apart in the window. Verify the five scenarios of "Choose the account of the list", "Recent list", "Projects that are off", "Projects of one account" and "Sign out of the account on the screen".
- [x] 4.5 Let only the account on the screen work by itself. Verify "Account that is not on the screen", "Account that the user leaves" and "Too many requests" with the log of the fake GitLab.
- [x] 4.6 Measure the pick of another account in `tests/speed.spec.ts`: its stored list, with a promise of 50 ms. Set the guard from this measurement, and leave the other limits unchanged. Write the numbers and the memory in design.md.
- [x] 4.7 Update `accounts.md`, `settings.md` and the table in the feature map. Verify that every scenario in `specs/` is named by a test.
- [x] 4.8 Check in the running app: go through adding, choosing, sending, a link without access and signing out, with two accounts and in three themes and at 700 px. With one account, compare the pictures with those of step 3. Then run `./check`.

## Workflow follow-up

- With the user, once, on gitlab.com: add a real second account through a private window. The fake sign-in cannot show what the page of GitLab does.
- Archive this change after `remove-glab`, `settings-and-first-run` and `instant-and-smooth`.
