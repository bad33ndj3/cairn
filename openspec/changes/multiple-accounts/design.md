# Design

## Context

See proposal.md for why. What the code does now, at `5adce36`:

- `oauth.ts` holds one pair of tokens. The stored login does not say whose it is, and cairn does not ask GitLab that after a sign-in.
- `store.ts` keeps rows by merge request (`gitlab.com/parcels/api!12`), not by person. Signing out leaves the texts, the code and the recent list.
- A stored version of a merge request has the person who read it (`me`). That is the only trace of an owner on this computer.
- Opening a merge request, or checking it again, gives GitLab the pending comments that it does not have. So the comments of one user go out as the next user, as private drafts.
- `main.ts` makes one of everything: store, login, budget, reviews, list. A call of the window says which merge request, never as whom.

Words used below. A **stack** is one store, login, budget, `gitlab`, `reviews`, `overview`, `faces` and job log, wired together as `main.ts` does now. The **first folder** is the data folder of today. **Forge** is the service: GitLab now, GitHub in a later change.

## Goals / Non-Goals

**Goals:**

- Mixing two accounts is impossible by how the parts are wired, not by a check that each function must remember.
- An older cairn can still open what this one leaves.
- `reviews.ts`, `overview.ts`, `gitlab.ts` and `budget.ts` do not learn that there are accounts.

**Non-Goals:**

- Code for another server or for GitHub.
- Protection against another program of the same user on this computer. That stays as it is now.

## Decisions

### 1. Storage: a folder and a stack for each account

```text
<data folder>/
  cairn.db, login-sealed              the first account, as today
  accounts/gitlab_gitlab.com_2/
    cairn.db, login-sealed            the second account
```

Every table belongs to the account, also `setting` and `face`. Two accounts are two databases and two instances of `createReviews`, `createOverview` and so on. A query of one account cannot give a row of the other, because it is another file.

- The name of a folder is the identity: forge, host and user number. The number is text, because another forge may count differently. The host is written so that it is safe in a file name.
- Each database has one new row in `setting`, `account`: forge, host, user number, user name, name, when it was added, and whether the user signed out. There is no separate list of accounts that can disagree with the folders. cairn finds them by looking in `accounts/`.
- A folder with a forge or a name that cairn does not know is left alone, and not shown.
- A folder with a login but without the row, after a crash, gets its identity from its name and the rest from GitLab.
- New folders and files get the rights of today: 0700 and 0600.
- Theme, text size and layout stay in the window. They are not of an account.

The price: "the code of the last 20 merge requests" becomes 20 for each account.

Rejected: a column `account` in every table. Then each of the 23 queries must name the account, and one that forgets it shows private text of another account. It also changes the primary keys, so SQLite must build the tables again, and an older cairn cannot use them.

### 2. Migration: the first folder stays, and gets an owner

Nothing moves for a user with one account. The first folder gets one owner, for good, and the row `account` says who.

**Who the owner is.** cairn asks GitLab (`GET /user`) with the stored login, before any other request as that account. The stored login then gets the user number next to its tokens. A login without that number, or with another one, comes from an older cairn, so cairn asks again. That costs one request at the first start after an update, and none after that.

**Without a connection.** The user number is not known yet, and nothing can be sent. cairn shows what is stored, as today. The window knows the account by a key (decision 8), and the key of the first folder is `first`, so nothing changes in the window when the owner becomes known. The first folder is always there, also before the very first sign-in.

**Signed out at the update.** The first account that signs in becomes the owner, as today.

**Sorting old rows.** Once, right after the owner is known and before the first other request:

| Row of a merge request | What cairn does |
| --- | --- |
| Its stored version was read by the owner | It stays |
| Its stored version was read by someone else | All its rows go to the folder of that person. A folder that is made for this gets the mark "signed out", so no choice of account appears |
| Nothing says who read it, and no stored version is of someone else | It stays. This is the normal case of one user with old texts |
| Nothing says who read it, and another stored version is of someone else | It stays. A pending comment that GitLab does not have in these words becomes a normal text: `pending` goes off and the link to GitLab goes away. The words stay |

The last row uses a state that cairn has: a text that is not added to the review. "Finish review" already says "It stays here", and only a click sends it. So it needs no new screen and no new table. A comment that GitLab has in the same words keeps its link, because GitLab itself says whether it is of this user.

The recent list shows the last 20 merge requests, and cairn keeps the stored version of the same 20. So normally every row that the user sees has an owner.

**A crash halfway.** Rows go one merge request at a time: first a copy into the other database (`INSERT OR IGNORE`), and after that is written, they leave the first one. Both databases use WAL, and then [SQLite does not promise one transaction over two files](https://sqlite.org/lang_attach.html). In this order a crash can only leave a row in both places, and the next start removes the extra one. The mark "sorted" is written last.

**An older cairn after this one.** It opens the first folder and ignores `accounts/`, the new row in `setting` and the new field in the login. When someone else signs in there, the login has no user number. After the next update, cairn asks GitLab, sees that it is not the owner, moves the login to the folder of that person and sorts once more. The stored list goes too, because it was made with that login.

Rejected:

- Moving everything to `accounts/`. An older cairn then finds nothing, or a copy that gets old, and a crash can hit the only login. The price of not moving is one account with a special folder. Only the function that finds the folders knows it.
- Guessing the owner from the newest stored version. It is wrong for a user who changed accounts, which is the case that matters.
- Asking the user about every old text. It is rare, and a text that waits for a click is already safe.

### 3. Tokens: a new login proves itself before it takes a place

`createOAuth` stays the login of one account: one pair of tokens, one vault, one renewal at a time. Each stack has one. So a renewal, "the login ended" and signing out can only touch their own file. [GitLab ends both old tokens at a renewal](https://docs.gitlab.com/api/oauth2/), which is now a matter of one account.

Signing in, always, also for the first account:

1. A loose login, with a vault that only exists in memory, does the sign-in in the browser. `accounts.ts` allows one at a time, because the address `127.0.0.1:47823` can have one listener.
2. It asks GitLab who the user is. No answer: end the new tokens at GitLab, store nothing, say so.
3. Find the folder of that person, or make it with its row `account`.
4. The login of that folder takes over the tokens (`takeFrom`): wait for a renewal that runs, write the new pair with the user number, use it, and then end the old pair at GitLab if there was one.

When this computer refuses to store the new pair and an old pair of the same person still works, the old one stays and the new one ends. Without an old pair, the new one works until cairn stops, as today.

A failure or a crash before step 4 leaves every stored login as it was. In step 4 the file is written as today: a new file, then a rename. The handover happens inside `oauth.ts`, so the tokens still never leave it.

- **The key.** All sealed logins use the one key in the keychain. Now each vault remembers and makes that key by itself. A second vault could then make a new key while the first one still uses the old one, and the first login could not be read after a restart. So all vaults share one keeper of the key. Signing out never removes the key. That is so today.
- **A computer that cannot store a login** keeps the second one until cairn stops, as today for the first. It does not touch the stored one.
- **Ended or signed out.** Only signing out by the user sets the mark in the row `account`. An account without a login and without the mark must sign in again, and stays in the choice of account. Signing out still removes the stored list, what was read ahead and the pictures, as today, and only of that account.

Rejected: one file with all logins. Every renewal of one account then writes the login of the others, and two renewals at once can lose one.

### 4. Adding a second account: say who the browser is, and let the user leave it alone

What GitLab offers, looked up on 25 December 2026. Nothing of this was tried on gitlab.com.

- [The documentation of the sign-in](https://docs.gitlab.com/api/oauth2/) lists the parameters of the authorize address. There is none to choose an account, or to ask for one.
- The source has `prompt` from OpenID Connect, a standard for signing in. [It only works for a request with the scope `openid`](https://github.com/doorkeeper-gem/doorkeeper-openid_connect/blob/v1.10.5/lib/doorkeeper/openid_connect/helpers/controller.rb), or when a setting is on that [is off by default](https://github.com/doorkeeper-gem/doorkeeper-openid_connect/blob/v1.10.5/lib/doorkeeper/openid_connect/config.rb) and that [GitLab does not set](https://gitlab.com/gitlab-org/gitlab/-/blob/master/config/initializers/doorkeeper_openid_connect.rb). cairn asks for `api` only. With `prompt=login`, GitLab also signs the user out in the browser, so out of their work.
- [The page that asks for permission](https://gitlab.com/gitlab-org/gitlab/-/blob/master/app/views/doorkeeper/authorizations/new.html.haml) shows the name and the user name, with "Authorize" and "Cancel". It has no way to another account.
- [GitLab skips that page only for a trusted application, or for one with a secret](https://gitlab.com/gitlab-org/gitlab/-/blob/master/app/controllers/oauth/authorizations_controller.rb). cairn sends no secret, so the user sees the name each time.
- [A browser stays signed in for up to seven days, or longer with "Remember me"](https://docs.gitlab.com/user/profile/). So the first account is what the user normally gets.

So cairn cannot choose, but it can prevent and repair:

- Before the browser opens: "Your browser may still be signed in as @robin. GitLab shows the name before you allow cairn. For another account, copy the address and open it in a private window." Buttons: "Open in the browser" and "Copy the address".
- After it, cairn asks GitLab who it is. Already here: the new login takes the place of the old one of the same person, so nothing breaks whatever GitLab does with the old tokens. The message says so and offers "Copy the address" again.
- Someone else than expected ("Sign in again" for @robin gives @robin-home): the login goes to @robin-home, and cairn says that @robin must still sign in.

The address in the clipboard holds no secret that gives access: the check value of the sign-in (`code_verifier`) never leaves cairn, and the address works once, for five minutes.

Rejected: `prompt=login` with the extra scope `openid`. It is not in the documentation, asks the user for more rights, and signs them out of GitLab in their browser. Also rejected: telling the user to sign out of GitLab first. It works, but it disturbs their work, so it is not the first advice.

### 5. A link: the account on the screen, and then a question

1. A row of the list or of "Recently opened" has an account. It opens with that one.
2. A pasted link opens with the account on the screen, also when another one could read it too. The name is in the band before and in the status bar after.
3. GitLab says "not found" for that account. Then cairn asks once for each other signed-in account whether it can read this merge request (one `GET`). The answer is a sentence and one button for each account that can.
4. None can: the message of today, with the names of the accounts that were asked. An account that could not answer is named apart.

An ended login or no connection is not "no access". Then the message of today shows, and no other account is asked.

cairn never opens with another account by itself, also when only one can. Opening decides who sends later, so the user makes that choice. It costs one click, in a rare case.

After "Open as @robin-home" the list keeps its own account. "Back" gives the list that the user left.

Rejected: trying all accounts and taking the first that works. In a project that both can read, the answer depends on the order, and the approval can come from the wrong person. Also rejected: asking each time. That is a question for every link, and most have one answer.

### 6. The list: one account at a time

The band of the start screen gets a button with the name, such as "@robin". It opens a menu with the accounts, as the project choice of the list does. It stands before "Sign out", only when two or more accounts are not signed out. It is in the band and not in the list, because the list is gone when a login ended, and then the user must still get to the other account.

- The name is always on the screen, in one place. On other screens the status bar has it: "gitlab.com · @robin" instead of "gitlab.com · you".
- A row in the menu has the user name and the host. So a GitHub account can stand there without another form, also when it has the same user name.
- cairn remembers the choice in the window, like the layout. When that account is gone, it takes the first one that is signed in.
- "Projects" in Settings follows the same choice and names the account.

Rejected: one list over all accounts. It is one place to look, and it needs no choice. But every row then needs an account, and the tired reader must read it each time before they click. Private work stands between the work, the first row of the list changes meaning, and the filters, the project choice and the empty list ("Nothing waits for you") get two meanings. The other way around is cheap: with a stack for each account, a merged list can still come later.

Also rejected: two buttons side by side instead of a menu. It saves a click, but it does not fit at 700 px next to the search field, and three accounts need another form.

### 7. Limits: a budget for each account, and only one that works by itself

- [GitLab counts for each user](https://docs.gitlab.com/user/gitlab_com/rate_limits/). `createGitLab` makes its own budget, so two stacks have two. `budget.ts` does not change, and "too many requests" stops one account.
- "At most 6 at once" becomes 6 for each account. Two accounts only ask at the same time when the user goes from one to the other, or when cairn looks who can open a link.
- Only the account on the screen looks for changes and reads ahead. The screens start both, and a screen has one account. When the user picks another account, main forgets what was read ahead for the one they left. Its pending comments and its answers that are on their way go on.
- The same page of GitLab names a limit for a whole group, which two accounts in the same group would share. It says that this limit is not in effect yet. cairn already reads the room that is left from each answer, so it needs nothing for that now.
- Speed: the first stack opens at the same moment as today. The other databases open when the window asks for the accounts. `tests/speed.spec.ts` keeps its limits and gets one number: from the pick until the stored list of the other account. The promise is 50 ms, as for the stored list after a restart. Task 4.6 measures it first, and then sets what `./check` holds.

The comment in `budget.ts` gives the limits of a minute. The page now also gives limits of an hour, which are lower for steady work. That is a separate change.

### 8. Modules: a request without an account does not compile

**In main there is no send function to forget the account with.** `accounts.ts` is the only file that makes stacks. A send function exists only inside a stack, tied to its login. `createGitLab(send)`, `createReviews(gitlab, store)` and the others keep their form, so their many tests do not change either. Main has no "current account" that could be the wrong one.

**Between window and main, the account is the first argument of every call about an account.**

```ts
/** `src/shared/account.ts`. A plain text or a merge request does not fit. */
export type AccountKey = string & { readonly accountKey: unique symbol }
export const firstAccount = 'first' as AccountKey

/** `src/shared/types.ts`. `Account` comes in step 4, with the first call that uses it. */
export type Account = { key: AccountKey; forge: 'gitlab'; host: string; user?: AccountUser; state: 'in' | 'in-until-quit' | 'ended' | 'out' }

type PerAccount<Calls> = { [Name in keyof Calls]: Calls[Name] extends (...args: infer Args) => infer Answer ? (account: AccountKey, ...args: Args) => Answer : never }
export type CairnApi = AppCalls & PerAccount<AccountCalls>
```

- The two groups are two types. `AppCalls`: the accounts, signing in, who can open a link, updates, the clipboard, opening a website, the color of the window. News about a picture is here too, because one listener hears all accounts. It says which account it is about. `AccountCalls`: all the rest, with the arguments of today.
- `main.ts` writes out the first group. The second group is one table in `calls.ts`, and `main.ts` gives every call of it to the window. The table has a place for each name in `AccountCalls`, or it does not compile. It is not in `main.ts`, because a test cannot load that file without Electron, and a test of a copy of the list proves nothing.
- `accounts.of(key)` comes before everything else in each of these calls. It finds the stack. An unknown key gives an error, and nothing goes out. That lookup is the check, so `check.ts` has no second rule.
- The key is `first` or the name of the folder. It never changes, also not when the owner of the first folder becomes known. A screen cannot name another folder, because only `accounts.ts` puts keys in the list where `of` looks.
- The window knows `first` without asking. The stored list is asked before the first paint, and a question about the accounts before it would make every start later. `first` is always there, also before the first sign-in.

**In the screens, a small file ties the calls to one account.** `account.ts` gives an object with `AccountCalls` for one key, and a React context with the key. In step 2, `main.tsx` provides `first` for the whole page. In step 4, the start screen gets the chosen account, and an open review its own. A screen writes `cairn.file(ref, …)` where it wrote `window.cairn.file(ref, …)`. A screen that still uses `window.cairn` for it does not compile.

Two things for step 4, seen while building this:

- A screen takes its calls once. `Review.tsx` keeps them in callbacks that it never makes again, and `Start.tsx` asks for the login only when it appears. So a screen must never get another account while it is open. Give the start screen `key={account}`, so it starts again. A review already starts again for each merge request that opens.
- "Search anything" stands beside the review and not inside it. It reads the text of the open review, and it opens links. So it needs the account of the review while one is open, and the chosen account otherwise.

Rejected:

- The account inside `MrRef`. Fewer lines change. But a `MrRef` is also stored, and made from a link, and there it has no account. So there would be two kinds, and every stored one must be repaired when it is read.
- Main remembers which account opened a merge request. Nothing changes in the screens. But the same merge request can be open as two accounts, one after the other, and then an answer that comes late, or a text that is saved late, goes to the wrong one. Nobody who reads the call can see that.
- The send function with an account argument. Then `gitlab.ts`, `reviews.ts` and `overview.ts` must all pass it on, and every one of them can pass the wrong one.

### 9. Tests: the login decides who the user is

- **Fake sign-in.** Every sign-in gives a pair of tokens of its own, also a second one of the same user. `browser` says who is signed in there. A token always means one user, and a renewal or a sign-out ends only the pair it came from. `endsOlder` lets a new sign-in end the older pairs of the same user, because the documentation of GitLab does not say what it does. The limit of requests counts for each user.
- **Fake GitLab.** `handle` gets the user of the token that the request had. It never takes the user from what the test set up, or a request of the wrong account would look right. `state.me` stays for tests with one user, as the default. Each line of the log and each write gets the user. A project can be closed for a user, and then GitLab answers 404.
- **Every call.** A test in `src/main/accounts.test.ts` goes over the table in `calls.ts`, which has all names in `AccountCalls`, and calls each without a key, with an unknown key, with `../`, and in the old way with a merge request first. Each gives an error, and the fake GitLab has no request.
- **No mix-up.** The scenarios "Same merge request with two accounts", "Private code", "Send as a clear account" and "Slow answer of the other account" run in the window, with writes compared by user.
- **One more request.** After a sign-in, and once after an update, cairn asks `GET /user`. The tests that count requests were read for this: none counts from the sign-in, and the one that names the first requests allows `user`.
- **Old data.** A test makes a database with the tables of `5adce36`, with two users. It stops the sorting after each write, starts again, and compares the result each time.
- **Back to an older cairn.** The login and the database that this version leaves are read with the rules of the old version: the tables, the fields of the login and its place.

### 10. What GitHub can use, and what it must change

It can use as it is:

- the identity (forge, host, user number as text), the folders, the row `account` and the shared key. So there is no second migration;
- the sign-in that proves itself first (decision 3, steps 1 to 4), because it only needs "who is this?";
- the key in every call, the stack, the menu, the names beside the buttons, and the rule for links.

It must change:

- `forge` gets a second value, and `accounts.ts` chooses the parts of a stack by it;
- `createOAuth` is written for GitLab: its addresses, its application, and tokens that are always renewed. How GitHub does this has to be looked up then. The vault keeps any text, so the place where a login is stored does not change;
- `reviews.ts` and `overview.ts` use the type of `gitlab.ts`, and the rule that only gitlab.com gets requests is in `oauth.ts`. That change decides what the two forges share;
- `link.ts` knows only the links of GitLab, and "who can open this link" must first look at the host;
- texts that say "GitLab" or "gitlab.com".

None of that is prepared here with an interface or an empty place.

## Files

Step 1 changes only test files. "Mechanical" means `window.cairn.x(…)` becomes `cairn.x(…)`, and nothing else.

| File | Step | Reason |
| --- | --- | --- |
| `src/main/accounts.ts` and `src/main/accounts.test.ts` (new) | 2, 3, 4 | Finds the folders, makes the stacks, signs in, gives old rows an owner, asks who can open a link |
| `src/main/calls.ts` (new) | 2 | The calls of an account in one table, each with its stack. They come from `main.ts` |
| `src/main/main.ts` | 2, 3, 4 | Gives that table to the window; the wiring of one stack moves to `accounts.ts` |
| `src/preload/preload.ts` | 2, 4 | The new calls; pictures come with their account |
| `src/shared/account.ts` (new) | 2, 4 | `AccountKey` and the key `first`; `Account` in step 4 |
| `src/shared/types.ts` | 2, 4 | The two groups of calls |
| `src/renderer/account.ts` (new) | 2 | The calls of one account, and the context |
| `src/renderer/main.tsx` | 2, 4 | Provides the account of the page |
| `src/renderer/faces.ts` | 2 | Pictures by account and person |
| `Review.tsx`, `CodeFile.tsx`, `MarkdownFile.tsx`, `Commits.tsx`, `Pipelines.tsx`, `Pin.tsx`, `paths.ts`, `Overview.tsx` in `src/renderer/` | 2 | Mechanical. `paths.ts` is not a screen, so it gets the calls from `Review.tsx`. `Overview.tsx` also keeps its last list by account (step 4) |
| `Threads.tsx`, `SearchAnything.tsx`, `Settings.tsx`, `Start.tsx` in `src/renderer/` | 2, 4 | Mechanical, and then the names, the choice and the help |
| `src/main/oauth.ts` | 3 | `takeFrom`, and the user number in the stored login |
| `src/main/vault.ts`, `src/main/keychain.ts` | 3 | One keeper of the key for all vaults |
| `src/main/store.ts` | 3 | The row `account`, and moving the rows of one merge request |
| `src/shared/connection.ts`, `src/renderer/facts.ts`, `src/renderer/Frame.tsx` | 4 | The name in the status bar |
| `src/renderer/Finish.tsx`, `src/renderer/Merge.tsx` | 4 | "Sends as" and "Merges as" |
| `src/renderer/StateCard.tsx` | 4 | Which account can open the link |
| `src/renderer/style.css` | 4 | The choice in the band |
| `tests/fake-oauth.ts`, `tests/fake-gitlab.ts` | 1 | Two users |
| `src/main/oauth.test.ts` | 1, 3 | New tests for two logins. The tests that are there do not change |
| `src/main/keychain.test.ts` | 3 | Two vaults, one key |
| `src/shared/connection.test.ts` | 4 | The name in the status bar |
| `tests/accounts.spec.ts` (new), `tests/speed.spec.ts` | 2, 3, 4 | The scenarios, and one number |
| `tests/app.ts`, `tests/login.spec.ts`, `tests/faces.spec.ts`, `tests/overview.spec.ts`, `tests/mac-app.spec.ts`, `tests/search-anything.spec.ts` | 2 | Lines that call the API by hand get the account |
| `.agents/skills/verify-cairn/features/`: `accounts.md` (new), `README.md`, `login.md`, `settings.md` | 3, 4 | The map of the features |

Not touched: `check.ts`, `gitlab.ts`, `budget.ts`, `reviews.ts`, `overview.ts`, `search.ts`, `logs.ts` and `faces.ts` in `src/main/`, `link.ts`, `pending.ts` and `design/tokens.json`.

## Risks / Trade-offs

- [Step 2 changes about 65 lines over 14 files in `src/renderer/`, and other work in those files collides] → The change is mechanical and has its own step. Merge it in a quiet moment, quickly after it is made.
- [The first folder has rows of two users that nothing tells apart, because the traces are older than the last 20 merge requests] → cairn then treats them as today. GitLab gets a pending comment only as a private draft, and "Finish review" shows every one before it is sent.
- [Until the owner is known, right after the update, cairn shows what the first folder has] → That is what it does today. It takes one request, once.
- [After signing out, a new person used to see the recent list of the one before. Now they do not] → That is the goal. The list comes back with its owner.
- [Private code of each account stays on the disk after signing out] → As today, with the same rights on the files. Removing an account from this computer is a separate change.
- [The page of GitLab that asks for permission can change] → cairn does not depend on it. It always asks GitLab who the login belongs to.
- [Two stacks use more memory] → The second one opens its database, and reads nothing until the user picks it. Measure it in step 4 with the memory test that is there.

## Migration Plan

Each step can be merged alone, and the safest one goes first:

1. **Two users in the fakes.** Only tests.
2. **The account in every call.** There is one account, and nothing looks different.
3. **A login and a folder for each account.** Old data gets its owner. Only someone who signs in as another user sees a difference: the texts of the one before are not there. Until step 4, the screen shows the account that signed in last.
4. **Add, choose and name.** What the user asked for.

Going back: the version of today opens the first folder after every step. Step 3 is the only one that changes stored data, and only for a person who used two accounts.
