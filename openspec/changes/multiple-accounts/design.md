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

**Who read here.** When every stored version has one and the same reader, that person is the owner, whoever signs in first and whoever's login is there. A choice that is wrong here cannot be repaired later: the folder has one owner for good, and texts on older merge requests would be with someone who never sees them.

| At the first request after the update | The first folder is of |
| --- | --- |
| One reader, and nobody is signed in | That reader. Someone else who signs in gets a folder of their own |
| One reader, and the login is of someone else | That reader, signed out. The login goes to the folder of its own person. That second person used the older cairn for sure, so words that would go out by themselves become normal texts |
| No reader, or more than one | The person of the login, or without a login the first one who signs in |

Someone who signs in for the first time after the update is no proof that two people used the older cairn. Then the texts of the only reader stay as they are, so a user with one account notices nothing.

**No answer about the login.** Nothing goes out for an account until its login was checked. cairn asks the keychain once for that check. When the keychain fails then and answers a moment later, the request that waits is refused, and the next one starts with the check. Signing out while GitLab answers the question keeps its mark "signed out".

**Sorting old rows.** Right after cairn asked GitLab who the owner is, and before the first other request. Not at a normal start, because then the login says it:

"Read by" is the name in the stored version. That is mostly the last reader. But 0.3.2 keeps the name when GitLab has nothing new for the next person who opens it.

| Row of a merge request | What cairn does |
| --- | --- |
| Its stored version was read by the owner, and nothing shows a second person | It stays as it is |
| Its stored version was read by the owner, and a second person was there: a stored version or the login is of someone else | It stays. Words that would go out by themselves become a normal text, see below |
| Its stored version was read by someone else | All its rows go to the folder of that person. A folder that is made for this gets the mark "signed out", so no choice of account appears |
| Nothing says who read it, and nothing shows a second person | It stays. This is the normal case of one user with old texts |
| Nothing says who read it, and a second person was there | It stays, with its words as a normal text. When rows of someone else go away, it leaves the recent list: it came after the last 20, so no screen had it, and it would move up now with the title of someone else |

Words that go out by themselves are a pending comment that GitLab does not have in these words, one that was sent without an answer, and the summary, which "Finish review" fills in. As a normal text, `pending` goes off, the link to GitLab goes away, and a summary becomes a comment on the whole merge request. `goesAlong` and `asText` in `pending.ts` are this rule. The words stay.

The reader of a stored version is only one person. The old database that the real code of 0.3.2 made for the tests has a merge request where @robin-home wrote, and that @robin opened after that. The comments of @robin-home are still pending there, and would go to GitLab as @robin. So with two users, "read by the owner" does not prove who wrote a text.

A normal text is a state that cairn has: a text that is not added to the review. "Finish review" already says "It stays here", and only a click sends it. So it needs no new screen and no new table. A comment that GitLab has in the same words keeps its link, because GitLab itself says whether it is of this user. When it is not, cairn drops its copy at the first check, and GitLab keeps the comment for its writer. A comment that GitLab got without cairn hearing it can be there twice: as a text, and as the pending comment of its writer.

The recent list shows the last 20 merge requests, and cairn keeps the stored version of the same 20. So normally every row that the user sees has an owner.

**A crash halfway, or a disk that does not work.** Both databases use WAL, and then [SQLite does not promise one transaction over two files](https://sqlite.org/lang_attach.html). So the rows go in two steps:

1. In one transaction in the first database: the owner is written, the words above become texts, and the rows of others go to a table `aside`. No screen and no older cairn sees that table. It is made only when there is something to put in it.
2. For each merge request: copy it to the other database in one transaction, read it back from the file, and only then remove it from `aside`. The other database keeps the number of the batch, so the same batch does nothing the second time, also when its owner changed the texts in between.

Before step 1 is written, nothing goes out. After it, the owner can work, also when the folder of the other person cannot be written. What waits in `aside` tries again at the next start. There is no mark "sorted": the owner in the login says that it is done.

Two texts can have the same name in both folders, such as the summary. Then both stay: the second one becomes a normal text. The first design used `INSERT OR IGNORE`, which loses it.

The parts that were made before the sorting can still hold a text of someone else. So `accounts.ts` makes them again, refuses every request of the old ones, and starts the window again.

**An older cairn after this one.** It opens the first folder and ignores `accounts/`, the new row in `setting` and the new field in the login. When someone else signs in there, the login has no user number. After the next update, cairn asks GitLab, sees that it is not the owner, moves the login to the folder of that person, sorts once more and starts the window as that person. The stored list goes too, because it was made with that login.

Rejected:

- Moving everything to `accounts/`. An older cairn then finds nothing, or a copy that gets old, and a crash can hit the only login. The price of not moving is one account with a special folder. Only the function that finds the folders knows it.
- Guessing the owner from the newest stored version. It is wrong for a user who changed accounts, which is the case that matters.
- The first one who signs in is always the owner. The first design did this. Someone who tries their private account first after the update then gets the old texts of their work account, and nothing can put them back.
- Moving the rows of one merge request at a time, straight to the other folder. When that folder cannot be written, either the owner cannot work, or the texts of someone else stay on the screen of the owner.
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
- Someone else than expected ("Sign in again" for @robin gives @robin-home): the login goes to @robin-home, and cairn says that @robin must still sign in. The screen stays with @robin. Only when nobody was signed in, the list goes to who came.
- "Open in the browser" while a sign-in waits opens the same address again. The screen that asked first can be gone.
- "Copy the address" while the browser is open gives the address of the same sign-in. The user sees the wrong name in GitLab first, and only then knows that they need it.

Main puts the address on the clipboard. The screen never gets it.

The address in the clipboard holds no secret that gives access: the check value of the sign-in (`code_verifier`) never leaves cairn, and the address works once, for five minutes.

Rejected: `prompt=login` with the extra scope `openid`. It is not in the documentation, asks the user for more rights, and signs them out of GitLab in their browser. Also rejected: telling the user to sign out of GitLab first. It works, but it disturbs their work, so it is not the first advice.

### 5. A link: the account on the screen, and then a question

1. A row of the list or of "Recently opened" has an account. It opens with that one.
2. A pasted link opens with the account on the screen, also when another one could read it too. The name stands in the band before and after.
3. GitLab says "not found" for that account. Then cairn asks once for each other signed-in account whether it can read this merge request (one `GET`). The answer is a sentence and one button for each account that can. Main only tells yes, no or "could not look". No title and no other words of the merge request go to the window, and nothing is stored.
4. None can: the message of today, with the names of the accounts that were asked. An account that could not answer is named apart.

The question goes through the same parts as every other request of that account. So it also waits until cairn knows whose login it is.

An ended login or no connection is not "no access". Then the message of today shows, and no other account is asked. An account that the user signed out is not asked and not named.

cairn never opens with another account by itself, also when only one can. Opening decides who sends later, so the user makes that choice. It costs one click, in a rare case.

After "Open as @robin-home" the list keeps its own account. "Back" gives the list that the user left. Someone who goes back before GitLab answered stays there: the late answer does nothing.

Rejected: trying all accounts and taking the first that works. In a project that both can read, the answer depends on the order, and the approval can come from the wrong person. Also rejected: asking each time. That is a question for every link, and most have one answer.

### 6. The name: one place on every screen, and the list of one account at a time

**The rule: an account that the user signed out is only in Settings.** Everywhere else, "two accounts" means two that the user did not sign out. One whose login ended still counts, because its work goes on after signing in.

**The name.** With two or more accounts, the picture and "@robin" stand at the right end of the band, on every screen. Others see an approval as the wrong person at once, also when the user takes it back. So the question "who am I now?" has one place to look, and the eye does not have to search for it.

- The right end, because everything else in the band changes with the screen: the places, the way back, the search field, "Open in GitLab". What stands last stays at the same place.
- On the start screen and in Settings it is the button that opens the choice. In Settings too, because its projects are of that account.
- In a merge request it only shows the name. Its tooltip says why: a merge request stays with the account that opened it, and the list is the place to choose another one. A button that does nothing would be a question each time.
- On a small window the search gives way, not the name. It then shows only its icon, because half a word costs more time than no word. On the start screen it stays a wide field, to type in. The title of the merge request leaves the band too: it stands right below it. A user name can have 255 characters, so a very long one is cut, with all of it in the tooltip.
- It has no colour of its own. It is easy to find by its place and its picture, and quiet for who does not look for it.

With one account, the band stays as it is. The status bar names the account in both cases: "gitlab.com · @robin" instead of "gitlab.com · you". "You" said nothing that the user did not know, and the name is what others see. Until cairn knows the name, it says "gitlab.com".

**The choice.** The list shows one account at a time.

- A row in the menu has the picture, the user name and the host. So two accounts with the same name on another host are two different rows. A row whose login ended says "sign in again". The chosen row has the check mark of the app, because its light background looks almost the same as a row under the mouse.
- cairn remembers the choice in the window, like the layout. When that account is gone, or the user signs out of it, it takes the first one that is signed in.
- Picking another account does not load the page again. The start screen and the "Projects" of Settings start again for that account, and the window keeps the last list of each one.

Rejected: one list over all accounts. It is one place to look, and it needs no choice. But every row then needs an account, and the tired reader must read it each time before they click. Private work stands between the work, the first row of the list changes meaning, and the filters, the project choice and the empty list ("Nothing waits for you") get two meanings. The other way around is cheap: with a stack for each account, a merged list can still come later.

Also rejected:

- The name only in the status bar, on the screens without a choice. It was the first design. The bar is small and quiet, and then the name jumps from the top to the bottom.
- The name beside the logo. It is the first thing to read, but it moves "Merge requests" and "Settings" by the length of the name.
- Two buttons side by side instead of a menu. It saves a click, but it does not fit at 700 px next to the search field, and three accounts need another form.

**Signing out moves to Settings.** It was an icon without words, right after the search field, and one click on it ended the login. Now it is the button "Sign out" in the row of the account, on its own line below the words, away from "Check connection". Beside it stands what stays: "2 texts that you did not send stay on this computer until you sign in again." So it needs no question: nobody gets there by mistake, nothing is lost, and "Sign in again" stands in its place after it. Signing out is rare, so the extra click costs little.

Two things came out of the running window. The help of "Add another account" and the words after a sign-in came below the end of the window, so they now come into view. And "Check connection" can find that a login ended. Then the row changes to "Sign in again", and says so itself.

### 7. Limits: a budget for each account, and only one that works by itself

- [GitLab counts for each user](https://docs.gitlab.com/user/gitlab_com/rate_limits/). `createGitLab` makes its own budget, so two stacks have two. `budget.ts` does not change, and "too many requests" stops one account.
- "At most 6 at once" becomes 6 for each account. Two accounts only ask at the same time when the user goes from one to the other, or when cairn looks who can open a link.
- Only the account on the screen looks for changes and reads ahead. The screens start both, and a screen has one account. When the user picks another account, main forgets what was read ahead for the one they left. Its pending comments and its answers that are on their way go on, and so does a check that already began. Nothing new starts.
- The same page of GitLab names a limit for a whole group, which two accounts in the same group would share. It says that this limit is not in effect yet. cairn already reads the room that is left from each answer, so it needs nothing for that now.
- Speed: the first stack opens at the same moment as today. The other databases open when the window asks for the accounts. `tests/speed.spec.ts` keeps its limits and also measures from the pick until the stored list of the other account. The promise is 50 ms, as for the stored list after a restart. It holds (median / slowest of 15 runs, in a hidden window):

  | | A short list | The longest list of the tests |
  | --- | --- | --- |
  | the first pick after a start | 6 / 20 ms | 29 / 34 ms |
  | going back | 7 / 22 ms | 28 / 29 ms |
  | memory with one account, and with two after both lists were on the screen | 241 → 254 MB | 268 → 330 MB |

  So `./check` holds these times to the rule that it has for every short time, twice the promise, and the memory to the 500 MB of the other pages.

The comment in `budget.ts` gives the limits of a minute. The page now also gives limits of an hour, which are lower for steady work. That is a separate change.

### 8. Modules: a request without an account does not compile

**In main there is no send function to forget the account with.** `accounts.ts` is the only file that makes stacks. A send function exists only inside a stack, tied to its login. `createGitLab(send)`, `createReviews(gitlab, store)` and the others keep their form, so their many tests do not change either. Main has no "current account" that could be the wrong one.

**Between window and main, the account is the first argument of every call about an account.**

```ts
/** `src/shared/account.ts`. A plain text or a merge request does not fit. */
export type AccountKey = string & { readonly accountKey: unique symbol }
export const firstAccount = 'first' as AccountKey

/** `src/shared/types.ts`. `Account` comes in step 4, with the first call that uses it. */
export type Account = { key: AccountKey; host: string; user?: Person; state: 'in' | 'in-until-quit' | 'ended' | 'out'; unsent: number }

type PerAccount<Calls> = { [Name in keyof Calls]: Calls[Name] extends (...args: infer Args) => infer Answer ? (account: AccountKey, ...args: Args) => Answer : never }
export type CairnApi = AppCalls & PerAccount<AccountCalls>
```

- The two groups are two types. `AppCalls`: the accounts, signing in, who can open a link, updates, the clipboard, opening a website, the color of the window. News about a picture is here too, because one listener hears all accounts. It says which account it is about. `AccountCalls`: all the rest, with the arguments of today.
- `main.ts` writes out the first group. The second group is one table in `calls.ts`, and `main.ts` gives every call of it to the window. The table has a place for each name in `AccountCalls`, or it does not compile. It is not in `main.ts`, because a test cannot load that file without Electron, and a test of a copy of the list proves nothing.
- `accounts.of(key)` comes before everything else in each of these calls. It finds the stack. An unknown key gives an error, and nothing goes out. That lookup is the check, so `check.ts` has no second rule.
- The key is `first` or the name of the folder. It never changes, also not when the owner of the first folder becomes known. A screen cannot name another folder, because only `accounts.ts` puts keys in the list where `of` looks.
- The window knows `first` without asking. The stored list is asked before the first paint, and a question about the accounts before it would make every start later. `first` is always there, also before the first sign-in.

**In the screens, a small file ties the calls to one account.** `account.ts` gives an object with `AccountCalls` for one key, and a React context with the key. In step 2, `main.tsx` provides `first` for the whole page. In step 3, the page remembers the account that signed in last, and starts again when that changes. So nothing that a screen keeps in memory goes from one account to the other. `main.ts` lets the page load only its own address again. A link that was typed stays in the field, and does not open by itself as the other account. In step 4 the page no longer starts again for another account: the start screen gets the chosen account, and an open review its own. A screen writes `cairn.file(ref, …)` where it wrote `window.cairn.file(ref, …)`. A screen that still uses `window.cairn` for it does not compile.

Two accounts now live in one page, so three things keep them apart:

- A screen takes its calls once. `Review.tsx` keeps them in callbacks that it never makes again. So a screen never gets another account while it is open: the start screen, the projects of Settings and "Search anything" have `key={account}`, and a review starts again for each merge request that opens.
- "Search anything" stands beside the review and not inside it. The bar of Cmd+F starts again together with it, because "Search anything" must hear that key first. It reads the text of the open review, and it opens links. So it gets the account of the review while one is open, and the chosen account otherwise.
- What a file keeps outside a screen is by account: the last list and what the user chose in it (`Overview.tsx`), the pictures (`faces.ts`), and the unchanged lines that the user opened in a file (`CodeFile.tsx`). The rest was read for this: drawings and colours are made from the text itself, and the words of a thread belong to the thread as one review got it.

**One list of the accounts, and main makes it.** `accounts()` gives every account with its name, its state and how many texts are not sent. Main says when it changed, and the window asks again. It also asks when Settings opens: main does not tell every text that is saved, and the words beside "Sign out" must have the right number. The band, the status bar, Settings, the start screen and the names beside the buttons all read that list, so they cannot say two different things. `state` comes from what is stored: without a login and without the mark "signed out", the login ended. So it is still right after a restart. The list asks GitLab nothing. An account whose database does not open is not in it.

Rejected:

- The account inside `MrRef`. Fewer lines change. But a `MrRef` is also stored, and made from a link, and there it has no account. So there would be two kinds, and every stored one must be repaired when it is read.
- Main remembers which account opened a merge request. Nothing changes in the screens. But the same merge request can be open as two accounts, one after the other, and then an answer that comes late, or a text that is saved late, goes to the wrong one. Nobody who reads the call can see that.
- The send function with an account argument. Then `gitlab.ts`, `reviews.ts` and `overview.ts` must all pass it on, and every one of them can pass the wrong one.

### 9. Tests: the login decides who the user is

- **Fake sign-in.** Every sign-in gives a pair of tokens of its own, also a second one of the same user. `browser` says who is signed in there. A token always means one user, and a renewal or a sign-out ends only the pair it came from. `endsOlder` lets a new sign-in end the older pairs of the same user, because the documentation of GitLab does not say what it does. The limit of requests counts for each user.
- **Fake GitLab.** `handle` gets the user of the token that the request had. It never takes the user from what the test set up, or a request of the wrong account would look right. `state.me` stays for tests with one user, as the default. Each line of the log and each write gets the user. A project can be closed for a user, and then GitLab answers 404.
- **Every call.** A test in `src/main/accounts.test.ts` goes over the table in `calls.ts`, which has all names in `AccountCalls`, and calls each without a key, with an unknown key, with `../`, and in the old way with a merge request first. Each gives an error, and the fake GitLab has no request.
- **In one page.** Two accounts open the same merge request after each other, without signing out and without loading the page again. A review that is open as @robin-home from the list of @robin sends as @robin-home. These tests find what a screen keeps by mistake.
- **No mix-up.** The scenarios "Same merge request with two accounts", "Private code", "Send as a clear account" and "Slow answer of the other account" run in the window, with writes compared by user.
- **One more request.** After a sign-in, and once after an update, cairn asks `GET /user`. The tests that count requests were read for this: none counts from the sign-in, and the one that names the first requests allows `user`.
- **Old data.** `old-data.test.ts` starts from two databases with two users and a text in every state. The real code of 0.3.2, and the code right before accounts, wrote them against the fake GitLab. The test keeps a copy of the folder at each write of the sorting, starts cairn on each copy, and compares the result. It also tries a full disk, a folder without rights, a broken database and a copy that cannot be read back.
- **Nobody mixed up.** Every text ends with the name of its writer. After all that a user can do, up to a finished review, the test compares that name with the user of each request in the fake GitLab.
- **A keychain that fails.** The tests let it fail 1 to 6 times and then answer. No request as someone else goes out, and one user can go on.
- **Back to an older cairn.** A test checks the tables, the fields of the login and the places that the older version uses. While building this, the code of 0.3.2 itself also opened the folder, wrote in it, renewed the login, and gave it back to this version.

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
| `src/main/old-data.test.ts`, `src/main/two-users-of-0.3.2.json`, `src/main/two-users-before-accounts.json` (new) | 3 | What an older cairn stored, and who gets it. The code of 0.3.2, and the code right before accounts, made the two files |
| `tests/start-accounts.ts` (new) | 3 | Starts the accounts and their calls without a window |
| `src/shared/pending.ts` and `src/shared/pending.test.ts` | 3 | Which words go out by themselves, and how they become a normal text |
| `src/main/accounts.ts` and `src/main/accounts.test.ts` (new) | 2, 3, 4 | Finds the folders, makes the stacks, signs in, gives old rows an owner, asks who can open a link |
| `src/main/calls.ts` (new) | 2, 3, 4 | The calls of an account in one table, each with its stack. They come from `main.ts`. Signing out sets the mark. `leave` forgets what was read ahead; `login` goes, because the list of accounts says it |
| `src/main/main.ts` | 2, 3, 4 | Gives that table to the window; the wiring of one stack moves to `accounts.ts`. Starts the window again |
| `src/preload/preload.ts` | 2, 4 | The new calls; pictures come with their account |
| `src/shared/account.ts` (new) | 2, 4 | `AccountKey` and the key `first`. In step 4 `Account`, and which ones count |
| `src/shared/types.ts` | 2, 3, 4 | The two groups of calls. `signIn` answers who it is |
| `src/renderer/account.ts` (new) | 2, 3, 4 | The calls of one account, the context, the list of accounts and the chosen one |
| `src/renderer/AccountName.tsx` (new) | 4 | The name in the band, and the choice |
| `src/renderer/main.tsx` | 2, 3, 4 | Provides the account of each screen |
| `src/renderer/faces.ts` | 2 | Pictures by account and person |
| `Review.tsx`, `CodeFile.tsx`, `MarkdownFile.tsx`, `Commits.tsx`, `Pipelines.tsx`, `Pin.tsx`, `paths.ts`, `Overview.tsx` in `src/renderer/` | 2 | Mechanical. `paths.ts` is not a screen, so it gets the calls from `Review.tsx`. `Overview.tsx` asks the stored list of the account of the page (step 3), and keeps its last list by account (step 4) |
| `Threads.tsx`, `SearchAnything.tsx`, `Settings.tsx`, `Start.tsx` in `src/renderer/` | 2, 4 | Mechanical, and then the names, the choice and the help. `Start.tsx` also starts the page again after a sign-in as someone else (step 3) |
| `src/main/oauth.ts` | 3 | `takeFrom`, and the user number in the stored login |
| `src/main/vault.ts`, `src/main/keychain.ts` | 3 | One keeper of the key for all vaults |
| `src/main/store.ts` | 3, 4 | The row `account`, and moving the rows of a merge request to another folder. How many texts are not sent |
| `src/shared/connection.ts`, `src/renderer/facts.ts`, `src/renderer/Frame.tsx` | 4 | The name in the status bar and in the band. The list of accounts knows the login, so `facts.ts` no longer does |
| `src/renderer/Finish.tsx`, `src/renderer/Merge.tsx` | 4 | "Sends as" and "Merges as" |
| `src/renderer/SignIn.tsx` (new) | 4 | One sign-in in the browser, for the start screen, a login that ended and another account. It comes from `Start.tsx` |
| `src/renderer/NoAccess.tsx` (new) | 4 | Which account can open the link. It comes from `StateCard.tsx`, which keeps the card |
| `scripts/ratchet.json` | 4 | Four effects fewer |
| `src/main/gitlab.ts` | 4 | One small question: can this login read this merge request? |
| `src/renderer/frame.css`, `src/renderer/settings.css`, `src/renderer/list.css`, `src/renderer/style.css` | 4 | The name in the band, the rows in Settings, the line "Sends as" |
| `tests/fake-oauth.ts`, `tests/fake-gitlab.ts` | 1, 3 | Two users |
| `src/main/oauth.test.ts` | 1, 3 | New tests for two logins. The tests that are there do not change |
| `src/main/keychain.test.ts` | 3 | Two vaults, one key |
| `src/shared/connection.test.ts` | 4 | The name in the status bar |
| `tests/accounts.spec.ts` (new) | 3, 4 | Signing out as one user and in as the other |
| `tests/choose-account.spec.ts` (new), `tests/speed.spec.ts` | 4 | Two accounts that are signed in together, and the time of a pick |
| `tests/address.spec.ts` (new) | 3 | The page can load its own address again, and no text can use that |
| `tests/app.spec.ts`, `tests/frame.spec.ts`, `tests/instant.spec.ts`, `tests/settings.spec.ts` | 4 | "gitlab.com · @robin", and signing out in Settings |
| `tests/app.ts`, `tests/login.spec.ts`, `tests/faces.spec.ts`, `tests/overview.spec.ts`, `tests/mac-app.spec.ts`, `tests/search-anything.spec.ts` | 2 | Lines that call the API by hand get the account |
| `.agents/skills/verify-cairn/features/`: `accounts.md` (new), `README.md`, `login.md`, `settings.md`, `merge-request-list.md` | 3, 4 | The map of the features |

Not touched: `check.ts`, `budget.ts`, `reviews.ts`, `overview.ts`, `search.ts`, `logs.ts` and `faces.ts` in `src/main/`, `link.ts` and `design/tokens.json`.

## Risks / Trade-offs

- [Step 2 changes about 65 lines over 14 files in `src/renderer/`, and other work in those files collides] → The change is mechanical and has its own step. Merge it in a quiet moment, quickly after it is made.
- [The second person left no version of their own, and no login. Then cairn cannot see that there were two, also not for a merge request of today] → It works as today. GitLab gets a pending comment only as a private draft, and "Finish review" shows every one before it is sent.
- [Everyone who left a version is one person, but another one, whose login is there, wrote older texts] → Those texts go with the only reader. Nothing goes out: they wait as normal texts, in the merge request where they were.
- [The texts of a merge request go to the person whose name is in its stored version, also a text that the other one wrote there] → cairn cannot know who wrote it. No text is lost, and each one waits for a click.
- [Viewed files and reading progress of a merge request without a known reader stay with the owner] → They are never sent, and the user can change them.
- [Another service that cairn cannot sign in to, such as an own GitLab server] → Its rows stay in the first folder as they are.
- [The sorting takes time] → 20 merge requests of 2 MB each, of two people: 0.24 seconds, once. For one user it only writes the owner, and every other start skips it.
- [Until the owner is known, right after the update, cairn shows what the first folder has] → That is what it does today. It takes one request, once.
- [After signing out, a new person used to see the recent list of the one before. Now they do not] → That is the goal. The list comes back with its owner.
- [Private code of each account stays on the disk after signing out] → As today, with the same rights on the files. Removing an account from this computer is a separate change.
- [The page of GitLab that asks for permission can change] → cairn does not depend on it. It always asks GitLab who the login belongs to.
- [Two stacks use more memory] → The second one opens its database, and reads nothing until the user picks it. After both lists were on the screen it is 13 to 62 MB more than with one account (decision 7).

## Migration Plan

Each step can be merged alone, and the safest one goes first:

1. **Two users in the fakes.** Only tests.
2. **The account in every call.** There is one account, and nothing looks different.
3. **A login and a folder for each account.** Old data gets its owner. Only someone who signs in as another user sees a difference: the texts of the one before are not there. Until step 4, the screen shows the account that signed in last.
4. **Add, choose and name.** What the user asked for.

Going back: the version of today opens the first folder after every step. Step 3 is the only one that changes stored data, and only for a person who used two accounts.
