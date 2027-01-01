# Tasks

Each group is one merge. The safest group goes first. Inside a group, the riskiest task goes first.

Names between quotes are scenarios in `specs/`. All data is invented. Only the fakes, a temporary `CAIRN_USER_DATA` and a temporary keychain are used. The one exception is task 2.2, which the user and the lead do together. No agent signs in to GitHub. Commands that open windows wait for the shared window lock.

`multiple-accounts` is merged, and the owner decided that GitHub comes before the open steps of the audit on testability.

## 1. Three words in one table (only GitLab)

- [x] 1.1 Add `src/shared/words.ts` with the name, the thing and the sign for GitLab. Let the texts of `src/shared/` and the messages of `src/main/` take them from there. Verify that every existing unit test passes unchanged.
- [x] 1.2 Do the same in the 23 files of `src/renderer/`, also in tooltips and names for a screen reader. Change only the search field and the words about an unknown link. Verify "A merge request", "Search field" and "Link of something else", and that the diff in `tests/` shows only those two texts.
- [x] 1.3 Count these words outside the table in `scripts/ratchet.mjs`, with a message that names `words.ts`. Verify by adding one such text to a file: the check fails and says what to do.
- [x] 1.4 Check in the running app: compare the start screen, a review, Settings and the dialogs with `origin/main`, in three themes and at 700 px. Only the search field differs. Then run `./check`.

## 2. The fake GitHub and the measurements (only tests)

- [ ] 2.1 Write `tests/measure-github.ts` for M1 to M7 in design.md. It signs in with the code, keeps the login in memory, only writes in the two repositories of its command line, and prints no names or tokens. Verify by reading it with the lead, and with a run without a login: it stops before the first request that writes.
- [ ] 2.2 With the user: register the app, make a free test organisation with two test users, a team, a private and a public repository, and run 2.1 before and after cairn is added to the private one. Verify that design.md has a result with the date for each of M1 to M7. Where a result differs from the plan, change the spec or the design before group 3.
- [ ] 2.3 Write `scripts/github-api.mjs`, and add the parts of the REST description and the GraphQL schema that cairn uses, with their date and licence. Add `graphql` as a development dependency. Verify that a second run changes nothing, and that no test uses the network.
- [ ] 2.4 Write `tests/fake-github.ts` with the sign-in, the list, reading, and the rules in decision 10. Verify with tests of the fake itself: it refuses an unknown address, a missing or unknown field, a wrong value, an answer that does not fit the description, a login of GitLab, and a `mutation` in a question that only reads.
- [ ] 2.5 Check in the running app: `./check` passes with no change in `src/`.

## 3. Sign in, and the list

- [ ] 3.1 Let `oauth.ts` take its GitLab parts from outside, and add `github-login.ts`. Verify that `src/main/oauth.test.ts` passes unchanged, and verify "Sign in", "Code that is too old", "The user refuses or stops", "No connection while waiting", "Login that is renewed", "Not used for a long time" and "Answer lost while renewing" in `src/main/github-login.test.ts`.
- [ ] 3.2 Let `accounts.ts` choose a stack by service, with the key `github_github.com_<number>`. Verify "A login goes to one service only" with both fakes in one test, "This account is already here", and that the version before this change opens the folder and shows the GitLab accounts as before.
- [ ] 3.3 Move the plain lists of GitLab to `gitlab-lists.ts`, as a commit of its own, and verify that `overview.test.ts` and `tests/overview.spec.ts` pass unchanged. Then add the list of GitHub. Verify all scenarios of `github-list`, and count the points of "Few questions" with the formula of GitHub.
- [ ] 3.4 Show the places that cairn can see. Verify "Below the list", "Empty list", "Nothing added yet", "The owner must approve", "Only some repositories" and "GitHub does not say it".
- [ ] 3.5 Give `budget.ts` the headers and the hour of GitHub. Verify "Too many requests", "Little room left" and "A part of an answer", and that the tests for GitLab pass unchanged.
- [ ] 3.6 Add the choice of service and the code to `SignIn.tsx`, and the service to the band. Let `useWords` look at the account: until now it always gives the words of GitLab. Verify "Choose the service", "Which account in the browser", "Code that somebody else sends", "Sign out", "The same name on both services" and "The start screen". A click on a row opens github.com for now.
  - Take away the default of GitLab from every parameter that has one, so that the type check names each call that gives no words.
  - `Root` in `main.tsx` stands above the account, and `AccountName.tsx` uses the words of the current account for every row of the menu. Give each row the words of its own account.
  - Still fixed on GitLab: `placeRefused` in `pending.ts`, `onlyGitLabCom` and the host in `notALink` in `link.ts`, and the name at the top of `oauth.ts`.
- [ ] 3.7 Add `github.md` to the feature map, and the promise of 50 ms for the stored list to `tests/speed.spec.ts`. Verify that the other limits did not change.
- [ ] 3.8 Check in the running app: add a GitHub account beside two of GitLab, choose each of them, and sign out, in three themes and at 700 px. Then run `./check`.

## 4. Read a pull request

- [ ] 4.1 Read one version: the pull request, its merge base, its files and its texts. Verify "Push while it opens", "Large file without a diff", "Very many files", "Very many commits" and "File that is not text" in `src/main/github.test.ts`.
- [ ] 4.2 Make the places of a comment functions of the service. Verify that the tests of `reviews` and `gitlab` pass unchanged.
- [ ] 4.3 Show the conversation. Verify "Thread on lines that changed since", "Text with a review", "Who may resolve", "General comment", "Text of others" and "Picture inside a private text".
- [ ] 4.4 Open links and rows of GitHub. Verify "Link of the other service", "No account on that service", "Link that cairn cannot open" and "Push while the user reads", and the existing scenarios of "Which account opens a link" with both fakes.
- [ ] 4.5 Say "Do this on GitHub" where sending comes later. Verify "Reading only" with the log of the fake: no request that writes, over every page of a pull request. Verify "A pull request" by searching all texts on these screens for the words of GitLab.
- [ ] 4.6 Update `github.md`. Check in the running app: read a pull request with 300 files, a renamed file and a picture, go back and open it again offline. Then run `./check`.

## 5. Since your review, pipelines and logs

- [ ] 5.1 Replace the list of versions in `reviews.ts` by the three questions of decision 2, as a commit of its own. Verify that the tests of `return-visit` and `reviews` pass unchanged.
- [ ] 5.2 Answer them for GitHub. Verify "Commits after the review", "Review with the website", "Force push", "Old commit that is gone" and "Too many files to compare", and "New commits after the review" in the list.
- [ ] 5.3 Show pipelines and logs. Verify "Workflow with two jobs", "Log", "Log that is gone", "Check of another program", "Nothing ran" and "Tab with the pipelines", and that the request for the log on the other host has no login.
- [ ] 5.4 Fill the card "Checks". Verify "Rule that GitHub does not name", "Failed check that is not required" and "GitHub is still working out the merge state".
- [ ] 5.5 Update `github.md`. Check in the running app: review on the fake website, push with force, and come back to the pull request. Then run `./check`.

## 6. Sending for GitLab in a file of its own (nothing changes)

- [ ] 6.1 Move `push`, `sync`, removing a draft, publishing, the decision, taking back and merging from `reviews.ts` to `gitlab-sending.ts`. Only move: no other name, message or order of requests. Verify that every existing test passes unchanged, and that the log of the fake GitLab for "Send a review", a lost answer at each request, and a merge is the same before and after, line by line.
- [ ] 6.2 Check in the running app: finish a review with a refused comment, and merge, on the fake GitLab. Then run `./check`.

## 7. Comment, answer and resolve

- [ ] 7.1 Teach the fake GitHub what M1, M3 and M5 showed, with a link to the result. Verify with tests of the fake.
- [ ] 7.2 Send one comment, an answer and a resolve. Verify "One comment", with a lost answer and with a stop of cairn at each request, for a line, a file, an answer and a general comment. Verify that a text with the same words as an older one is still sent.
- [ ] 7.3 Verify "Several lines", "Line that GitHub does not take", "File that did not change", "Answer in a thread", "Resolve" and "Project where cairn was not added" in the window.
- [ ] 7.4 Verify "There is one already" and "Started while cairn is open" for a single comment.
- [ ] 7.5 Update `github.md`. Check in the running app: comment on a line, a file and in a thread as two accounts, one of each service. Each fake has only the texts of its own user. Then run `./check`.

## 8. Finish a review

- [ ] 8.1 Teach the fake GitHub what M2 and M4 showed. Send a review in the three steps of decision 6. Verify "The review arrived", "The review did not arrive", "cairn cannot look", "cairn stops while sending" and "One that cairn left behind" with a lost answer and a stop at each request: at the end there is one review, and every text is there once.
- [ ] 8.2 Verify "Send a review", "One comment refused", "Pending comments changed", "There is one already", "Comment on an older version", "Add to the review" and "Send one while others wait". After each stop, read the fake as another user: nothing, or everything.
- [ ] 8.3 Verify "Newer version before sending", "Push at the same moment", "Approval cannot be taken back" and "Approval that stays".
- [ ] 8.4 Verify "Summary that GitHub asks for", "Own pull request", "Name beside the button" and "Merging" in the window.
- [ ] 8.5 Update `github.md` and the table in the feature map. Verify that every scenario in `specs/` is named by a test.
- [ ] 8.6 Check in the running app: a whole review from the list to the approval, with an answer, a file comment and a push in between, in three themes and at 700 px. Then run `./check`.

## Workflow follow-up

- With the user, once, on github.com: a real review in the private test repository of 2.2, before cairn is used on real work.
- Decide on question 1 (merging) after some weeks of use. It gets a proposal of its own.
- Archive this change after `multiple-accounts`.
