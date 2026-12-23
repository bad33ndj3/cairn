# Design

## Context

- `src/renderer/main.tsx` shows either the start screen or a review. Search anything, the Cmd+F bar and the update line are next to them.
- The review owns the watch (`createWatch` in `src/shared/watch.ts`): a look every 30 seconds while the window can be seen, a longer wait after each failure (`pauseAfter`), and the wait that GitLab asks for. Its problems are `quiet` (a look in the background) or `stale` (a refresh the user asked for, with a banner).
- The overview asks for its list every 5 minutes and on focus.

## Decisions

### 1. One frame, facts from the screen

`main.tsx` draws the band, the screen and the bar in one column. The band and the bar stay in the page when the screen changes, so a screen reader hears nothing new when the user goes back and forth.

The screen on top tells its facts with `useScreenFacts` (`src/renderer/facts.ts`): the time of the last check, whether it is checking, the problem, Refresh, the merge request, pending comments and a failed pipeline. The review and the overview tell them. The login comes from the start screen with `tellLogin`. Functions in the facts stay the same object, so a new render of the review draws the bar again only when something it shows changed. The facts end in a layout effect, before the next screen tells its own.

### 2. What the bar says about the connection

`connection()` in `src/shared/connection.ts` is the rule, with unit tests:

- `navigator.onLine` is false: "You are offline. You can read on."
- No login, or the login ended: "gitlab.com · not signed in". Never said out loud, because the start screen or the banner asks to sign in.
- A failed check: the words the review already used: "GitLab does not answer. cairn keeps trying." or "GitLab asks cairn to wait.".
- Otherwise only the account: "gitlab.com · you".

The account is always in the bar, next to the words of a problem. The name of the service comes from one place, `gitlab` in the same file: the host for the account and the name for every sentence. Another service, such as GitHub, is another value of that type, and the bar then says "github.com · you" and "GitHub does not answer." With two accounts the bar shows both, each with its own words when it has a problem.

Only a problem of a check in the background is said out loud. A refresh that the user asked for already has a banner, which is an alert. The live region is always in the page and empty when there is nothing to say, so the time of the check is never announced.

### 3. Refresh stays a button named Refresh, and the bar is quiet until the screen is behind

The first bar said "Signed in to gitlab.com · you" with a check mark, "Checked 4 s ago" and Refresh. Three signs for "all is well", and the seconds jumped every 10 seconds. Now the bar says nothing about the check while the screen is up to date: Refresh, then the account. The time of the last check is the tooltip of Refresh.

Refresh stands first, so no words can move it. Its name and width never change. The pending comment notice tells the user to "click Refresh", the scenario "Nothing new" says the button does not change during a look, and many window tests press "Refresh". The tooltip is on a wrapper around the button, not on the button: the button itself does not change at a check, and a screen reader does not read the time. During a check by itself the icon turns and the button can still be pressed. A press during a check starts no second check. It shows "Checking GitLab…", because the answer that is on its way is the newest there is.

`behind()` in `src/shared/behind.ts` is the rule for the words, with unit tests. It knows only times, limits and whether the last check failed. It knows nothing about GitLab.

- The limit is 2 minutes in a review and 10 minutes in the list. A review checks every 30 seconds and waits 1 minute after a miss, so one slow or missed check is 1:30 old at most. The list checks every 5 minutes, so a normal pause is never 10 minutes.
- Over the limit the bar says "12 min behind": whole minutes, then hours, then days. Never seconds.
- A real problem shows at once, as before: offline, not signed in, GitLab does not answer, GitLab asks cairn to wait, a stored version. The age joins it after the limit.
- After a hidden window or a sleeping computer the screen checks first. The words wait 10 seconds for that check, and appear only when it fails or takes longer. The bar sees sleep when its own timer fires more than 5 seconds late.
- The bar has no clock that ticks. `nextChange()` says when the words can change, and one timer waits for that moment.

A failed pipeline and pending comments stand at the right end, so the words on the left cannot move them. With a connection the bar says "2 pending comments" and the tooltip says where they are kept. Offline it says the whole sentence.

New words come in from just below and old words fade out, with `transform` and `opacity` only. Under `prefers-reduced-motion` nothing moves.

The wrapper around Refresh also says in which state the last check is (`data-check`: confirmed, checking, stored, failed) and when it was (`data-checked`). Tests and the start probe of the speed tests read these, now that the words are gone.

### 4. The search field opens Search anything

The field is an input with no value of its own. A click, Enter or the first typed or pasted letter opens Search anything with those letters. Search anything takes the focus, and gives it back to the field when it closes. `openSearchAnything()` is exported next to the window.

### 5. Contour lines

Eight paths of one wave each, drawn once. CSS moves them sideways (`flow`) and lets them breathe (`breathe`). The band gets the class `still` while `document.visibilityState` is hidden, which pauses both animations. `prefers-reduced-motion: reduce` turns them off. The zone hides below 1100 px. A mask fades both ends, and the zone is a flex item between the title and the field, so no text stands on it.

### 6. Focus ring on the band

`.band :focus-visible` and the field's `:focus-within` take `on-brand`. In Lavender `accent` is the colour of the band. The contrast check already tests `on-brand` on `bg-brand` at 4.5:1.

## Risks

- Window tests that measure positions compare before and after in the same layout, so 76 px less height does not change them. Tests that need a long page still have one at 900 and 1000 px.

### 7. The field where the user types keeps its height

The frame makes the page 76 px shorter. Then a new comment field can open half below the page, and the page scrolls it into view. The place keeper (`src/renderer/keeper.ts`) kept the height of the field from the moment it got the focus, before that scroll, so a look with news put it back 38 px lower ("New comment while typing", `tests/watch.spec.ts`). The keeper now also takes the height of the field when the user types in it: that is where the user sees it.
