# Proposal

## Why

cairn has two ways to talk to GitLab today. On gitlab.com it uses its own OAuth login. OAuth is the standard way to let an app act for you without giving it your password. For every other GitLab server, and when the client id is empty, cairn starts `glab`, the GitLab command line tool, for each request.

The owner decided on 18 December that `glab` leaves cairn completely. Two reasons:

- One login is easier to explain, test and keep safe than two.
- Our own test showed that `glab` 1.131 sends a personal access token (the `PRIVATE-TOKEN` header) on to another host after a redirect. cairn's own login refuses to follow a redirect away from the GitLab API, and the tests under "the token goes only to GitLab" in `src/main/oauth.test.ts` prove it.

## What Changes

- cairn talks to GitLab only through its own OAuth login and the GitLab REST API. It never starts `glab` or any other program for this.
- **BREAKING** cairn works only with gitlab.com for now. A link to another GitLab server gets a clear message: cairn works with gitlab.com only for now. No request goes out for it. The link stays in the field.
- **BREAKING** An empty `CAIRN_CLIENT_ID` no longer turns cairn's login off. There is no `glab` route left to fall back to.
- A merge request on another server that is already in the recent list stays there. Opening it shows the same message. Its stored pending comments stay on the computer, so they come back when other servers are supported.
- The help for "cairn cannot find glab" and "sign in with `glab auth login`" goes away. A login that GitLab no longer accepts always offers "Sign in with GitLab".
- The window tests sign in with cairn's own login, against a fake GitLab on this computer. They no longer use a fake `glab`.
- The Mac app no longer looks for `glab` in the usual folders or in the `PATH` of the login shell.

Not in this change:

- Other GitLab servers. They come later, also through OAuth. Each server needs its own OAuth application, so that is a separate change.
- The `reading-order` skill (`skills/reading-order/`). It runs inside the coding agent of the merge request author, not inside cairn. See decision 1 below.
- Any change to the OAuth login itself: the PKCE flow, the token vault and the redirect rule stay as they are. PKCE is the extra check that lets a desktop app use OAuth without a secret.
- GitHub.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

These capabilities exist only in active changes, because `openspec/specs/` is still empty. This change can be archived only after the change that defines them.

- `start-and-connection` (from `read-merge-request` and `write-review`): "Sign in" drops the `glab` route and gains the message for another server. "Recently opened" no longer promises different hosts side by side. "Write only when asked" no longer names the login of `glab`.
- `mac-app` (from `mac-app`): "Start from Finder" no longer looks for `glab`.
- `desktop-verification` (from `agent-ready-repo`): "Check the limits of a review" proves a private login with cairn's own login. This uses the exact wording of commit `a6d6647` on branch `feat/agent-ready-rest`, so both orders of merging give the same text.

## Impact

- `src/main/glab.ts` goes away. `src/main/main.ts` sends every request through the OAuth client and refuses any host other than gitlab.com before a request goes out.
- `src/shared/types.ts`: `Login` loses `'glab'`. `ProblemKind` loses `not-installed` and `no-login`, and gains a kind for another server.
- `src/renderer/Start.tsx` and `src/renderer/Review.tsx`: the `glab` help goes away. The sign-in section is always there.
- `src/main/gitlab.ts` and `src/main/reviews.ts`: a 401 that reaches them means "not allowed", because the OAuth client already handles an ended login.
- `src/skill/reading-order.ts` imports `readAnswer` from `src/main/glab.ts`. That function, and its unit test in `src/main/reviews.test.ts`, move under `src/skill/`.
- Tests: `tests/app.ts` `start()` and `doctor()`, the fake GitLab link (from `gitlab.example.com` to `gitlab.com`), and the tests that check `glab` messages in `tests/app.spec.ts`, `tests/watch.spec.ts` and `tests/mac-app.spec.ts`. `tests/fake-glab.mjs` stays only for `tests/skill.spec.ts`.
- Docs: `README.md` (the `glab` paragraph, the Finder note and `CAIRN_CLIENT_ID=`), the verify-cairn feature map gotcha in `.agents/skills/verify-cairn/features/login.md`, and the open tasks 3.3, 3.4 and 5.3 of `read-merge-request`, which become obsolete.
- `openspec/config.yaml` already says that cairn does not use `glab`.

## Ready when

- `grep -rn glab src/main src/renderer src/shared src/preload` finds nothing.
- `tests/app.ts` sets no `CAIRN_GLAB`, and no window test outside `tests/skill.spec.ts` starts `glab`.
- `./check` passes, including the window tests, with every test signed in through cairn's own login against the local fake.
- In the running app, a link on `gitlab.example.com` shows the gitlab.com-only message, and the fake GitLab sees no request for it.
- `openspec validate --all --strict` passes.

## Decisions

The owner approved both on 18 December.

1. **The `reading-order` skill keeps `glab` for now.** The skill script runs inside the coding agent of the merge request author. It uses the login of `glab` there, and never reads a token. The owner said "not in cairn", and the skill is not part of the app. Do move `readAnswer` out of `src/main/` so the app holds no `glab` code. Look at the skill again when other servers come, because it has the same redirect risk.
2. **Recent entries on another server stay.** cairn keeps them, with their stored pending comments, and shows the gitlab.com-only message when one is opened. Deleting them would lose text that the user did not send. Hiding them would make the user think the text is gone.
