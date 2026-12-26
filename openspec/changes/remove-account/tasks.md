# Tasks

Names between quotes are scenarios in `specs/`, or tests. Tests use the fake GitLab with invented data.

## 1. The end of a login

- [x] 1.1 A login that cannot be read gives the answer that GitLab was not told. Verify "Login that cannot be read" in `src/main/oauth.test.ts` and `src/main/accounts.test.ts`, and "without its key" in `src/main/keychain.test.ts`.

## 2. Remove everything of an account

- [x] 2.1 Only the files of this account go, for the first account and for another one. Verify "The first account" and "Another account" in `src/main/accounts.test.ts`, and "Remove one of two accounts" and "Remove the only account" in `tests/remove-account.spec.ts`, which look for the words in every file.
- [x] 2.2 Everything that can fail comes first, and changes nothing. Verify "More texts than the question said", "Another program has the database open", "Another program starts to write", "Another program that writes during the move" and "whatever fails" in `src/main/accounts.test.ts`, and "alone" in `src/main/store.test.ts`.
- [x] 2.3 A stop at every change of a file leaves the account whole or gone, and a text of after that stays. Verify "Stop halfway a removal" in `src/main/accounts.test.ts`, which writes that text as an older cairn does, and starts twice.
- [x] 2.4 Texts for another person go to that person first. Verify "Text that waits for another person" in `src/main/accounts.test.ts`.
- [x] 2.5 Damaged files stay, and the question names them. Verify "Damaged files" in `src/main/accounts.test.ts` and `tests/remove-account.spec.ts`.
- [x] 2.6 A busy request brings nothing back. Verify "Open merge request" and "Request that waits" in `src/main/accounts.test.ts`.
- [x] 2.7 A first start without a data folder works, and a file aside takes along what SQLite left beside it. Verify "First start" in `src/main/accounts.test.ts` and "what SQLite left" in `src/main/store.test.ts`.

## 3. Settings

- [x] 3.1 The words about what stays, the button and the question. Verify "Words about what stays" and "Question before it goes" in `tests/remove-account.spec.ts`.
- [x] 3.2 The reason of a failed removal is on the page, also without the row. Verify "does not open after a removal that failed" in `tests/remove-account.spec.ts`.
