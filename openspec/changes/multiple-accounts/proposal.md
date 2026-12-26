# Proposal

## Why

cairn knows one login. A person with a work account and a private account on gitlab.com must sign out and in again to change. After that, cairn shows and sends the unsent texts of the first account as the second one, because nothing on this computer says who wrote them.

## What Changes

- A user can add more than one GitLab account. Each account has its own login. When one login ends, the others go on.
- Everything that cairn keeps belongs to one account: unsent texts, viewed files, the place where the user stopped, stored code, the recent list, the project choice and the pictures of people.
- The start screen shows the list of one account. With two or more accounts, the band names the account on every screen, always at the same place. On the start screen and in Settings, that name is the button to choose another one.
- The status bar names the account: "gitlab.com · @robin" instead of "gitlab.com · you", also with one account.
- A merge request belongs to the account that opened it, until the user leaves it. With two or more accounts, every place that sends says as whom, such as "Approve as @robin".
- A pasted link opens with the account on the screen. When that one has no access, cairn says which other account does, and the user chooses.
- Settings lists every account, with "Add another account" and "Sign out". The icon that signed out with one click beside the search field is gone.
- When the browser gives an account that cairn already has, cairn says so and helps to get to the other one. The sign-in address can be copied, for a private window.
- What an older cairn stored stays, and gets an owner. A text that may be of someone else is never sent without a click.

This change is ready when:

- the existing window tests pass with one account, with the same expectations. Three things in them change: lines that call the API of the window by hand name the account, the status bar says "@robin" where it said "you", and signing out goes through Settings;
- every scenario in `specs/` has a test that passes;
- in every test with two accounts, the fake GitLab takes the user from the login that it received, and the log has no request of the wrong user;
- a call without an account does not compile, and a test over all calls shows that main refuses an unknown account;
- the limits in `tests/speed.spec.ts` stay as they are, and the stored list of another account keeps the same promise as the stored list after a restart (50 ms);
- `./check` passes.

Not in this change:

- Other GitLab servers. Each needs an OAuth application of its own, as `remove-glab` recorded.
- GitHub. It is the next change. The identity of an account and the places where it is stored already fit it. Nothing is built that only GitHub would use.
- One list over all accounts, or a number of waiting merge requests for an account that is not on the screen.
- Names that the user gives to an account, such as "Work".
- Removing the texts of an account from this computer. Signing out keeps them, as now.

## Open Questions

None of these changes the design. The advice is what the design does now.

1. Should cairn say that something waits in the account that is not on the screen? Advice: no, not yet. It costs requests in the background, and it interrupts work with private things.
2. Does the user want an own name for each account, such as "Work"? Advice: start with the user name of GitLab. It is the name that others see, so it is the safest one next to a button that sends.
3. Did the user already use both accounts in this cairn, by signing out and in? Advice: sort the old data in every case. If nobody ever did this, that part of step 3 can go.

## Capabilities

### New Capabilities

- `accounts`: which accounts cairn has, what belongs to each one, and as whom cairn reads and sends.

### Modified Capabilities

- `start-and-connection`: "Sign in" says one login for each account.
- `settings-page`: "Account" says one row for each account, and a way to add one.
- `speed`: "Never more than GitLab allows" counts the 6 requests at once for each account.

They are defined in changes that are not archived yet: `remove-glab`, `settings-and-first-run` and `instant-and-smooth`. Archive those first.

Three other places say something that this change alters: "Signed out" in `first-run` (the card shows again, unless another account is signed in) and "Sign out SHALL remain accessible by name" in `design-fidelity`, which is now true in Settings. `app-frame` had the words "gitlab.com · you". The words of the last two are corrected in this change, because they are about every user. The first one is still true with one account.

## Impact

- Main: `accounts.ts` and `calls.ts` (new), and `main.ts`, `oauth.ts`, `vault.ts`, `keychain.ts`, `store.ts`. In `gitlab.ts` one small question. Not `budget.ts`, `reviews.ts` or `overview.ts`.
- Preload and shared: `account.ts` (new), `preload.ts`, `types.ts`, `connection.ts`.
- Screens: `account.ts` (new), and every screen file that calls the API of the window. design.md lists each one with the reason.
- Tests: the fake sign-in and the fake GitLab know two users.
- On this computer: a folder `accounts/` beside the files of today. An older cairn ignores it and still opens the first account.
- No new dependency, and no more access to GitLab than now.
