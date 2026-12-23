# Design

## Decisions

### 1. The no-access screen is a cover, not a new place

`App` keeps the link that GitLab did not give. While it is set, a `main` with the card lies over `.screen`, and what was there stays mounted under it with [`inert`](https://developer.mozilla.org/en-US/docs/Web/HTML/Global_attributes/inert): no focus, no clicks. So Back costs nothing: the start screen keeps its typed link and its list, and an open review keeps its place, its pending text and its scroll. A wrapper with `display: contents` carries `inert`, so the layout of the screens does not change.

### 2. Only a 404 takes the screen

`src/main/gitlab.ts` turns a 404 into `no-access`. Other problems (a wrong link, another server, sign in, GitLab that does not answer) keep the line on the start screen with Try again, because trying again can help there. GitLab answers 404 for a project the user cannot see as well as for one that does not exist ([GitLab REST API, status codes](https://docs.gitlab.com/api/rest/troubleshooting/#status-codes)), so the card says both.

### 3. Offline is tested with Chromium's offline mode and a silent GitLab

[`BrowserContext.setOffline`](https://playwright.dev/docs/api/class-browsercontext#browser-context-set-offline) makes `navigator.onLine` false in the window and fires `offline`, which is what the status bar listens to. cairn's main process uses Node's fetch, which that mode does not touch, so the test also cuts the fake GitLab. Both together are what a real loss of the network does.

### 4. No banner after adding a comment while offline

Adding a comment while GitLab does not answer used to set the review's red banner. When `navigator.onLine` is false the problem goes to the quiet state instead: the bar says it, the card of the comment says "Only on this computer". Online, a failure still shows the banner as before.
