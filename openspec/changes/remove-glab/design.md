# Design

## Context

See proposal.md for why. The current state, in short:

- `src/main/main.ts` builds two senders. The OAuth client in `src/main/oauth.ts` handles gitlab.com. `src/main/glab.ts` starts `glab api` for every other host, and for gitlab.com too when `CAIRN_CLIENT_ID` is empty.
- `oauthHost` is fixed to `gitlab.com`. Only a test can point the OAuth client at another server, with `CAIRN_OAUTH_SERVER`. `testServer()` in `main.ts` accepts only `http://127.0.0.1:<port>`, and only when `CAIRN_USER_DATA` is set. This guard must stay as it is.
- Every window test starts through `start()` in `tests/app.ts`. It sets `CAIRN_CLIENT_ID=''` and a fake `glab` (`tests/fake-glab.mjs`) that answers for `gitlab.example.com` from the fake GitLab folder. Only `tests/login.spec.ts` uses the OAuth client, with `tests/fake-oauth.ts` on a loopback port.
- `src/skill/reading-order.ts` imports `readAnswer` from `src/main/glab.ts`.

## Goals / Non-Goals

**Goals:**

- One way to reach GitLab: the OAuth client, for gitlab.com only.
- Every window test signs in through the real OAuth code, without a real browser and without a new back door.
- A clear message for any other host, with no request sent.

**Non-Goals:**

- Support for other GitLab servers. That needs an OAuth application per server, and a way to register or pick one.
- Changes to the OAuth flow, the token vault or the redirect rule.
- Removing `glab` from the `reading-order` skill (decision 1 in proposal.md).

## Decisions

### 1. Tests sign in through the real flow, with the browser replaced

This is the riskiest part, so tasks start here.

`start()` signs in the same way `tests/login.spec.ts` does today, but for every window:

1. One fake OAuth server per fake GitLab. `start()` makes it with `createFakeOAuth(fake.folder)` the first time it sees a fake. It keeps it for the whole test, across restarts, and closes it in the `windows` fixture. Its tokens live longer than any test, unless a test changes that.
2. The app gets `CAIRN_CLIENT_ID=<test client>`, `CAIRN_OAUTH_SERVER=<fake url>` and its own `CAIRN_USER_DATA`. `testServer()` accepts this unchanged. `CAIRN_GLAB` is gone.
3. After the doctor, if `cairn.login()` is not `'in'`, the harness replaces `shell.openExternal` in the main process with a recorder. It does that with Playwright's [`electronApplication.evaluate`](https://playwright.dev/docs/api/class-electronapplication#electron-application-evaluate). The main process calls `shell.openExternal` at the moment of sign-in, so the recorder is used. Then the harness calls `cairn.signIn()` from the page, the same call the "Sign in with GitLab" button makes.
4. The harness takes the recorded address and refuses it unless its origin is the fake's `127.0.0.1` address. It fetches that address from the test process. The fake answers with a redirect to cairn's own loopback callback, which receives the code and asks the fake for tokens with the PKCE verifier. This is the [authorization code flow with PKCE](https://docs.gitlab.com/api/oauth2/#authorization-code-with-proof-key-for-code-exchange-pkce) and the [loopback redirect](https://datatracker.ietf.org/doc/html/rfc8252#section-7.3) that the real login uses.
5. The harness puts the original `shell.openExternal` back, and checks that the start screen says "Signed in to gitlab.com".

`start()` gets an option to stay signed out, for the sign-in tests and the "Not signed in" scenarios.

The doctor also checks that `CAIRN_OAUTH_SERVER` is the `127.0.0.1` address of this test's fake, and that `CAIRN_GLAB` is not set.

Alternatives we rejected:

- **An environment variable that gives cairn a token.** It is fast, but it is a second way in, next to `testServer()`, and it would ship in the app. It weakens the guard.
- **Writing a stored login into the profile before start.** The vault is encrypted with Electron's [`safeStorage`](https://www.electronjs.org/docs/latest/api/safe-storage), and it is tied to the server address. The test would have to copy the vault format. That breaks when the vault changes.
- **Keeping `glab` only for tests.** Then the tests would not run the code that users run.

Three traps the harness must handle:

- **Restarts.** A stored login holds the server address, including the port. A restart must reuse the same fake OAuth server, or cairn says "not signed in" where a test expects the offline version. Offline tests keep the server and set `cut` on the fake GitLab. The fake OAuth server already drops the connection when the fake GitLab gives no answer.
- **No real gitlab.com.** The main process uses Node's `fetch`. That does not go through Chromium's network stack ([Electron `net` explains the two stacks](https://www.electronjs.org/docs/latest/api/net)), so `--host-resolver-rules` does not stop it. A window test without `CAIRN_OAUTH_SERVER` could reach the real gitlab.com. So `start()` always sets it, also without a fake GitLab. Then it points at a fake on this computer. Without a fake GitLab, that fake answers every API request with 200 and echoes the request back.
- **401 in a fake GitLab.** Today a fault with HTTP 401 means "not signed in with `glab`". Through the OAuth client, a 401 starts a refresh and one retry, and then ends the login. Tests for an ended login use `oauth.end()` or `oauth.expire()` instead of a 401 fault.

### 2. The packaged Mac app reuses a login

`tests/mac-app.spec.ts` starts the packaged app like Finder does, and attaches over the Chrome DevTools protocol. It cannot reach the main process there, so it cannot replace `shell.openExternal`. A sign-in there would open the real browser.

So the test first signs in with `start()` on the same data folder, and closes that app. Then it starts the packaged app with the same `CAIRN_CLIENT_ID`, `CAIRN_OAUTH_SERVER` and data folder. Both use `--use-mock-keychain`. The stored login must then open in the packaged app.

If the packaged app cannot read a login stored by `npm start`, the fallback is to drive the packaged app through `start()` with `CAIRN_APP` (the inspect build of `CAIRN_MAC_INSPECT=1 npm run mac`), with the short Finder `PATH`. Task 1.3 finds out which one works.

### 3. One sender, and a check for the host

`main.ts` always builds the OAuth client. Its `send` is the only `SendRequest`. A request for any host other than `oauthHost` fails with a new problem kind, `other-server`, before `fetch` runs.

`reviews.open` also checks the host right after it reads the link. So a recent entry on another server shows the message without touching its stored data. The screen treats `other-server` like `bad-link`: it shows the message and has no "Try again" button.

`CAIRN_CLIENT_ID` stays as an override for tests. An empty value now means the built-in client id, so there is no way to turn the login off.

### 4. Fewer problem kinds

- `not-installed` goes away. Nothing can be missing.
- `no-login` goes away. The OAuth client turns a 401 into a refresh, and then into `sign-in` when the login is over. A 401 that still reaches `src/main/gitlab.ts` means GitLab refuses this action for this account. That is `not-allowed`. The extra `user` check in `approve` is no longer needed there, because the OAuth client already does it for a POST.
- `Login` loses `'glab'`. The sign-in section on the start screen is always there.

### 5. `readAnswer` moves to the skill

`readAnswer` reads what `glab api --include` prints. Only the skill needs it now. It moves to `src/skill/`, with its unit test. `tests/fake-glab.mjs` stays only for `tests/skill.spec.ts`. That test keeps its own host, because the fake GitLab link moves to gitlab.com.

### 6. The fake GitLab link moves to gitlab.com

`link` in `tests/fake-gitlab.ts` becomes `https://gitlab.com/parcels/api/-/merge_requests/12`. Tests and screenshots that show `gitlab.example.com` change with it. `src/shared/link.test.ts` keeps `gitlab.example.com`, because reading a link does not depend on the host.

## Risks / Trade-offs

- [Users of a self-hosted GitLab lose access] → The message says so plainly, and keeps their stored text. Other servers through OAuth is the next step.
- [Each window start now does a sign-in, which takes time] → It is a few local requests. Task 1.2 measures the full window suite before and after. A restart in the same folder reuses the stored login and skips the sign-in.
- [The harness replaces `shell.openExternal`, and some tests replace it too] → The harness puts the original back after sign-in. Tests that replace it later keep working.
- [The mock keychain may not let the packaged app read a login from `npm start`] → Task 1.3 checks this first, and decision 2 names the fallback.
- [A window test reaches the real gitlab.com by mistake] → `start()` always sets a loopback server. The doctor fails a run that has none.

## Migration Plan

- Nothing changes in the stored data. Recent entries and pending comments on other servers stay where they are.
- A user who started cairn with `CAIRN_CLIENT_ID=` to use `glab` for gitlab.com now sees "Sign in with GitLab" once.
- Rollback: revert the change. The stored login and data do not depend on it.
- Archive order: this change modifies requirements that exist only in the active changes `read-merge-request`, `write-review`, `mac-app` and `agent-ready-repo`. Archive it after all four.
