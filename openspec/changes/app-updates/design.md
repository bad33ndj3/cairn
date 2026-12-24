# Design

## Context

See `proposal.md` for why. Today:

- `scripts/mac-app.mjs` copies Electron 45.8.1 into `out/cairn.app`, flips the fuses and signs it ad hoc with `codesign --sign -`. The app identifier is `app.cairn`. The version comes from `package.json`, which says `0.1.0`. There are no tags and no GitHub Releases yet.
- The app in `/Applications` today shows `designated => cdhash H"…"` and `TeamIdentifier=not set` for `codesign -d -r-`.
- The login is a file in the data folder. `src/main/vault.ts` encrypts it with Electron's `safeStorage`, whose key is in the keychain of macOS. An unreadable login is treated as no login: the user signs in again, and reviews and pending comments stay.
- The repository is public on GitHub. `.github/workflows/check.yml` runs on pull requests with read rights only, and has a job on `macos-latest`.
- No Apple Developer account and no certificate is in use, and the owner wants none.

Words used below:

- **Signature**: data that `codesign` adds to the app. It proves the files were not changed since signing, and it can name who signed.
- **Designated requirement**: the rule inside a signature that says "if you see me again, here's how you tell it's really me". macOS uses it to know that a new build is the same app.
- **Quarantine**: a mark that the browser puts on a downloaded file. Gatekeeper, the guard of macOS for downloaded apps, checks only files with this mark.
- **App Management**: a privacy setting of macOS. It decides which apps may change other apps in `/Applications`.
- **Feed**: a small JSON file that says which version is the newest and where its zip is.

## Goals / Non-Goals

**Goals:**

- Updates without a terminal, without a certificate and without a question from macOS after the first install.
- No new npm dependency and no server of our own.
- The riskiest step is proved before the code around it is written.

**Non-Goals:**

- Using the owner's real login keychain or real `/Applications/cairn.app` in tests or proofs.
- A release process for other systems.

## Decisions

### 1. Electron's updater cannot take an ad hoc build

An ad hoc signature has a designated requirement, but [it is tied to that one build](https://developer.apple.com/documentation/technotes/tn3127-inside-code-signing-requirements): "Ad hoc signed code … has a DR but it's tied to that specific version of the code."

Electron's [`autoUpdater`](https://github.com/electron/electron/blob/v45.8.1/docs/api/auto-updater.md) says: "Your application must be signed for automatic updates on macOS. This is a requirement of `Squirrel.Mac`." [Its guide to code signing](https://github.com/electron/electron/blob/v45.8.1/docs/tutorial/code-signing.md) says the same. Electron 45.8.1 pins Squirrel.Mac at commit [`fffea30`](https://github.com/electron/electron/blob/v45.8.1/DEPS). At that commit, Squirrel [reads the designated requirement of the running app](https://github.com/Squirrel/Squirrel.Mac/blob/fffea30e4a339a7f7d69a3391314b72548d209bd/Squirrel/SQRLCodeSignature.m#L78-L80) and [accepts a downloaded app only when it meets that requirement](https://github.com/Squirrel/Squirrel.Mac/blob/fffea30e4a339a7f7d69a3391314b72548d209bd/Squirrel/SQRLCodeSignature.m#L127). With an ad hoc signature the requirement is the checksum of the running build, so every new build is refused.

[electron-updater](https://github.com/electron-userland/electron-builder/blob/master/packages/electron-updater/src/MacUpdater.ts) calls the same `autoUpdater` on macOS, through "a proxy server for native Squirrel.Mac". So it has the same limit. [update-electron-app](https://www.electronjs.org/docs/latest/tutorial/updates) and update.electronjs.org sit on top of it too.

### 2. Options compared

| Option | Terminal | Questions from macOS | Work |
| --- | --- | --- | --- |
| A. cairn says a new version exists and opens the release page | No | Allow in System Settings for every version, and the keychain for every version | Small |
| B. Electron's updater or electron-updater | — | — | Cannot work with ad hoc (decision 1) |
| C. Homebrew cask in an own tap | Yes, `brew upgrade` | None | Small |
| D. Sparkle 2 through its command line tool | No | Once at the first install | 1–2 days, and a Sparkle key to keep |
| E. Own updater: `net.fetch`, `ditto`, and a swap when cairn quits | No | Once at the first install | About a day, no new dependency |

**A** fails "no nagging". A browser download gets the quarantine mark. Since macOS Sequoia [the user must allow such an app in System Settings, Privacy & Security](https://developer.apple.com/news/?id=saqachfa), for every new version.

**C** needs a terminal for every update. Homebrew also [deprecated `--no-quarantine` and will disable casks that fail Gatekeeper](https://brew.sh/2025/11/12/homebrew-5.0.0/).

**D** can work. [Sparkle accepts an update when its EdDSA signature is right, even when the app is ad hoc signed](https://github.com/sparkle-project/Sparkle/blob/2.x/Sparkle/SUUpdateValidator.m). It runs from Electron through [`sparkle-cli`](https://sparkle-project.org/documentation/sparkle-cli/). But it needs an appcast, an EdDSA key as a secret, and a native tool in the bundle. No Electron app was found that does this.

**E is chosen.** It is the smallest step that works with ad hoc builds, and every part is a tool that macOS or Electron already has.

### 3. No certificate: what macOS checks, and when

Gatekeeper checks an app [only when it carries the quarantine mark](https://developer.apple.com/forums/thread/666452) ("Gatekeeper usually only kicks in the app is quarantined"). Whether an app's own files get that mark is set by [`LSFileQuarantineEnabled`](https://developer.apple.com/documentation/bundleresources/information-property-list/lsfilequarantineenabled). cairn's `Info.plist` does not have that key, and cairn has no sandbox. So a zip that cairn downloads itself has no quarantine mark.

A spike on macOS 27.2.1 with plain Node showed this: a downloaded file and an app unpacked from it with `ditto -x -k` had only `com.apple.provenance`, no `com.apple.quarantine`. The ad hoc app then opened without a dialog. The window tests check the same for Electron's `net.fetch`.

```text
                     first install             updates            keychain
no certificate       blocked once, allow       silent             asks never, with
(this plan)          in Privacy & Security                        the key in security
Developer ID +       opens after the           silent             same
notarized            normal first question
```

What `codesign --verify --deep --strict` proves for an ad hoc app: the files match the signature inside the app. It does not prove who made them. Where the update comes from rests on the feed: HTTPS to `github.com`, the repository of the project, and the size and SHA-256 checksum in the feed (decision 6).

**Proved on 18 December** (task 1.1, macOS 27.2.1, Apple silicon, the owner's account), with a throwaway ad hoc app `cairn-update-proof.app` in `/Applications`:

- Version 1 was opened with `open`. It downloaded version 2 itself from `127.0.0.1` with `curl`, unpacked it with `ditto -x -k`, and started a detached script with `setsid`. The script waited for the PID, renamed the bundle to `.old`, moved the new one in and opened it. Version 2 did the same to version 3. Both swaps ended with exit code 0 for every `mv`, and version 3 ran from `/Applications` two seconds after the start.
- **No dialog appeared.** The TCC log, the log of the privacy checks of macOS, had no App Management request (`kTCCServiceSystemPolicyAppBundles`) for the test app. It had only the normal silent preflight of Gatekeeper, `kTCCServiceDeveloperTool`.
- The downloads and the installed app had only `com.apple.provenance`, no `com.apple.quarantine`. Gatekeeper scanned each version (`GK evaluateScanResult: 2`, `team: (null)`) and did not block.
- The account of the owner could rename bundles in `/Applications`, although it is not in the `admin` group.
- The detached script survived the end of the app that started it.

Not covered by this proof, and therefore owner tasks: a first copy that came from a browser download with the quarantine mark, and an Electron app instead of a small C program. The window tests check the quarantine mark for Electron's `net.fetch`.

### 4. The feed is a file in each release

The feed is one flat object: the version, the address of the zip, its SHA-256 and its size. Squirrel is not used, so its nested format brings nothing.

Every release gets three files per processor, `arm64` (Apple silicon) and `x64` (Intel). Each is built on a GitHub Mac of that kind:

```text
cairn-0.2.1-darwin-arm64.zip
cairn-darwin-arm64.json      {"version": "0.2.1",
                              "url": ".../cairn-0.2.1-darwin-arm64.zip",
                              "sha256": "…", "size": …}
cairn-mac-arm64.dmg          the disk image for a first download, with a link to Applications
```

A release build asks for the feed of its own processor, such as `https://github.com/bad33ndj3/cairn/releases/latest/download/cairn-darwin-arm64.json`. The disk image is only for people. Its name has no version, so `releases/latest/download/cairn-mac-arm64.dmg` always gives the newest one. GitHub [sends that address to the asset of the latest release](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases). The `url` inside points to the zip of that exact tag, so the feed and the zip always belong together.

cairn checks the feed itself:

- It compares versions as three numbers and only goes up.
- The zip must come from the same host and the same `releases` path of the same repository as the feed.
- The SHA-256 is 64 hex characters, and the size is a whole number below 1 GB.

### 5. The login key goes to the keychain through `/usr/bin/security`

Electron says about `safeStorage` that ["without a valid, consistent signature, macOS may not recognize different builds of your app as the same application, which can cause the Keychain to re-prompt the user for permission on every update"](https://github.com/electron/electron/blob/v45.8.1/docs/api/safe-storage.md). Apple's DTS says a keychain item ["is tagged with the DR of the creating app and any future versions of that app must be able to satisfy that requirement"](https://developer.apple.com/forums/thread/98484). Every ad hoc build has another requirement (decision 1), so the question would come after every update. Any updater has this problem, not only this one.

The way out is the one of [go-keyring](https://github.com/zalando/go-keyring/blob/master/keyring_darwin.go), which [GitHub CLI uses](https://github.com/cli/cli/blob/trunk/go.mod): let the `security` tool of macOS create and read the item. The man page of `security` (`man 1 security`, under `add-generic-password`) says: "By default, the application which creates an item is trusted to access its data without warning." That application is then `/usr/bin/security`, which is signed by Apple and stays the same after a cairn update.

How cairn uses it:

```text
first save   random 32-byte key ──▶ security -i, stdin: add-generic-password -U -s cairn -a login -w <key>
             login JSON ──AES-256-GCM(key)──▶ <data folder>/login-sealed   (mode 600)
load         security find-generic-password -s cairn -a login -w ──stdout──▶ key ──▶ decrypt the file
```

- The key goes to `security` on standard input, through its interactive mode `security -i`, as go-keyring does. The process list shows only `security -i`. Reading uses `-w`, which prints the key to standard output. The key and the tokens never appear in an argument or a log.
- The tokens stay in the encrypted file, as today. The keychain only holds the key, which is written once.
- The trade-off: **any process of the same user can read the key without a question**, with `security find-generic-password -w -s cairn`. It stays encrypted on disk and closed while the keychain is locked. That is the same level as GitHub CLI, and better than a plain file.
- The data protection keychain would be safer, but it needs entitlements ["authorized by a provisioning profile"](https://developer.apple.com/documentation/technotes/tn3137-on-mac-keychains), which needs an Apple team. Keytar is [archived](https://github.com/atom/node-keytar) and has the same per-build question as `safeStorage`.
- On other systems `safeStorage` stays, as today.

Moving an existing login, once:

```text
start ─▶ login-sealed exists? ─yes─▶ use it
            │ no
            ▼
         old login file (safeStorage) exists? ─no─▶ signed out
            │ yes
            ▼
         read it with safeStorage ─fails─▶ delete it ─▶ signed out: sign in again, reviews stay
            │ ok
            ▼
         save it as above ─▶ delete the old file
```

Reading the old file may make macOS ask once about the old keychain item, because the first release has another signature than the owner's own build. That is the last time.

**Proved on 18 December** (task 1.2), in a temporary keychain that was deleted afterwards:

- `security -i` took the `add-generic-password -U … -w <key>` command on standard input from a pipe, printed nothing, and ended with 0. While it waited, `ps` showed only `/usr/bin/security -i`. A failing `find-generic-password` in this mode ends with 44. But an `add-generic-password` into a keychain that does not exist ended with 0 and printed nothing. So cairn reads the key back after every write, and only a key that comes back counts.
- Two ad hoc builds with different checksums (`CDHash` `861bb18…` and `04fb938…`) each started `security find-generic-password -w` themselves. Both read the key at once, with no dialog. One build updated the key through `security -i`, and the other read the new key.
- The item's access list names only `/usr/bin/security`, with the requirement `identifier "com.apple.security" and anchor apple`.
- `create-keychain` did not change the keychain search list of the user, and the list was the same afterwards.

Found while building (task 2.3): when the keychain that `security` must write to does not exist, and the home folder has no keychains either, macOS shows its own dialog to reset the keychains. A window test hit this once; nobody answered it, and the test stopped its own `security` process. So tests only use temporary keychains that exist, and "Keychain not available" is tested with a fake keychain in `src/main/keychain.test.ts`. A real user without a login keychain would see the same dialog of macOS, as with any app.

Not covered: the owner's login keychain. That stays an owner task.

### 6. Integrity without a signature on the feed

The feed comes over HTTPS from `github.com`, and only people with write rights on the repository can publish a release. The zip must match the size and SHA-256 in that feed. An Ed25519 signature on the feed would add little while its key sits in the same workflow: anyone who can publish a release can also sign it. It would help when the key stays on the owner's Mac. That is later work, for when other people install cairn.

### 7. What the user sees

```text
start ─▶ wait 1 min ─▶ check ─▶ no newer version ─▶ nothing
                         │
                         ├─▶ offline or feed broken ─▶ nothing, try in 6 h
                         │
                         └─▶ download quietly ─▶ size, checksum and app intact?
                                                   ├─ no  ─▶ nothing, try in 6 h
                                                   └─ yes ─▶ quiet line: "cairn 0.2.1 is ready.
                                                             It starts the next time you open cairn."
                                                             [Restart now] [×]
quit ─▶ the new app takes the place of the old one in /Applications
"Restart now" ─▶ the same, and then cairn opens again
```

- No dialog, no notification, no Dock badge, no sound. The quiet line sits in a corner of the window and does not move the review.
- cairn never restarts by itself. A normal quit installs the update but does not open cairn again.
- "Restart now" quits as a normal quit does: the window closes first and saves the place, and every draft was already saved on each change. Only then does the swap start.
- "Check for Updates…" in the app menu checks at once and shows the state in the same line, including "could not check" with a link to the release page. Without that menu choice, errors stay silent.
- Six hours is often enough for security releases of Electron, and rare enough that the requests do not matter.

### 8. The updater in main

All update code lives in `src/main`. Preload gives the screens four calls: read the state, hear when it changes, "Restart now", and "open the release page". The screens get no address and no network access.

```text
check     net.fetch(feed) in its own in-memory session ─▶ parse (shared rule)
download  net.fetch(zip) ─▶ <data folder>/update/cairn-<v>.zip, counting size and SHA-256 while it streams
unpack    ditto -x -k zip <data folder>/update/<v>/
verify    codesign --verify --deep --strict <v>/cairn.app
          Info.plist: CFBundleIdentifier is app.cairn, CFBundleShortVersionString is <v>
install   at quit: a detached /bin/sh script waits for cairn's PID to end,
          renames cairn.app to cairn.app.old, moves the new app in, removes the old one,
          puts the old one back when a step fails, and opens cairn after "Restart now"
```

- The updater runs only when the `package.json` inside the app has `updateFeed`, and only when the app runs from `/Applications`. A copy that runs from Downloads runs from a hidden copy that macOS made, and then the check says to move cairn to Applications.
- `net.fetch` runs in [its own session](https://github.com/electron/electron/blob/v45.8.1/docs/api/session.md) without `persist:`, so it keeps no cookies on disk. The request filter of the main session, which blocks every address outside the app, stays as it is.
- The requests carry no token or cookie. They go to `github.com` and the host it redirects to.
- The release workflow writes the feed address into the app. So `npm start`, `npm run mac` and `CAIRN_CHECK` builds never make a request for updates. The rules for versions, the feed, the state and the timing are pure functions in `src/shared`, with tests beside them.
- Tests may give a feed and a target app only on `http://127.0.0.1`, and only together with `CAIRN_USER_DATA`, the same rule as the test sign-in server. Without that, the target is always the running app in `/Applications`.
  - A release build, with `updateFeed` in its `package.json`, ignores every `CAIRN_TEST_*`. So these variables can never point a real install at another feed.
  - `CAIRN_TEST_FEED` is the feed on `127.0.0.1`. `CAIRN_TEST_TARGET` is a `cairn.app` in the temporary folder. `CAIRN_TEST_FIRST_CHECK` shortens the first minute, so a test sees the check in the background.
  - With a test target, the swap script writes what happened and the open command into the data folder, and never runs `open`.
  - The updater's session uses Chromium's network, so the tests let Chromium reach only `127.0.0.1` (`--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`). Every test checks the addresses the updater asked for.

### 9. The release workflow

A new workflow, `.github/workflows/release.yml`, starts on a tag `v*`:

```text
tag v0.2.1
build (read-only)
  ├─ check: tag equals the version in package.json, and the commit is on main, else stop
  ├─ ./setup
  ├─ npm run test:release  with CAIRN_UPDATE_FEED   (rule tests, `npm run mac`, then the window tests that need a Mac)
  ├─ codesign --verify --deep --strict, ditto -c -k --keepParent  ─▶ zip;  write the feed
  └─ upload zip + feed as an artifact
publish (contents: write, no code of the repository)
  └─ download the artifact, gh release create v0.2.1  zip + feed
```

- The build runs twice: on `macos-latest`, which is [Apple silicon (arm64)](https://docs.github.com/en/actions/reference/runners/github-hosted-runners), and on `macos-15-intel` (x64). GitHub plans to [end its Intel Macs in fall 2027](https://github.com/actions/runner-images/issues/13045); then the Intel build goes. Standard runners are [free in public repositories](https://docs.github.com/en/billing/concepts/product-billing/github-actions).
- It needs no secret besides the token GitHub gives every job.
- Only the publish job of this workflow has `contents: write`. It runs no npm and no script of the repository. `check.yml` stays read-only.
- `npm run mac` without `CAIRN_UPDATE_FEED` works as today: no feed.
- The page of the release starts with a short install text for people, and then the notes that GitHub makes. The text stands in the workflow, because the publish job reads no file of the repository. A rule test compares it with the README.

### 10. Versions

cairn compares the version in its own `package.json` with the feed. `scripts/mac-app.mjs` already copies that version into `CFBundleShortVersionString`. A release therefore starts with a version bump in a pull request, then the tag. The workflow refuses a tag that does not match.

### 11. Moving from today's app

The app in `/Applications` today has no feed, so it never looks. The owner installs the first release by hand, once. At its first start the login moves to the new key (decision 5). macOS may ask once about the old keychain item. If the owner refuses, cairn asks to sign in again. Reviews and pending comments stay, because the data folder is the same (`~/Library/Application Support/cairn`).

## Risks / Trade-offs

- [macOS asks about App Management, or refuses the swap] → Task 1.1 showed no question on macOS 27.2.1. A later macOS may change that. Then the swap fails, the old app stays, and the owner installs by hand once.
- [Any process of the user can read the login key] → Accepted, as for GitHub CLI. The tokens stay encrypted in a file with mode 600.
- [Someone with write rights publishes a bad release] → Then cairn installs it. Protect `v*` tags, and release only from `main`. An Ed25519 key on the owner's Mac would close this (decision 6).
- [A release breaks the data of an older version] → cairn never goes back. A newer version must open the data folder of the older ones. A broken release is fixed with a newer one.
- [The swap fails halfway, for example on a full disk] → The script puts the old app back. The next check downloads again.
- [Each update is a full zip of about 100 MB or more] → Acceptable for a few releases a month.
- [The feed address points to "latest"] → GitHub's latest release is ["the most recent non-prerelease, non-draft release"](https://docs.github.com/en/rest/releases/releases#get-the-latest-release). A pre-release or a draft is never installed by accident. Release only from `main`.
- [The window tests cannot show a real `/Applications`] → They swap a test app in a temporary folder, with a fake feed on `127.0.0.1`. The real update is checked by the owner in the owner tasks.

## Research sources

The research for this plan is in the owner's notes "cairn laten updaten zonder certificaat" of 18 December. Its sources:

- Squirrel.Mac [`SQRLCodeSignature.m` at `fffea30`](https://github.com/Squirrel/Squirrel.Mac/blob/fffea30e4a339a7f7d69a3391314b72548d209bd/Squirrel/SQRLCodeSignature.m#L78-L140), electron-builder [`MacUpdater.ts`](https://github.com/electron-userland/electron-builder/blob/master/packages/electron-updater/src/MacUpdater.ts).
- Electron 45.8.1 docs: [auto-updater](https://github.com/electron/electron/blob/v45.8.1/docs/api/auto-updater.md), [safe-storage](https://github.com/electron/electron/blob/v45.8.1/docs/api/safe-storage.md), [code-signing](https://github.com/electron/electron/blob/v45.8.1/docs/tutorial/code-signing.md).
- Apple: [TN3127](https://developer.apple.com/documentation/technotes/tn3127-inside-code-signing-requirements), [TN3137](https://developer.apple.com/documentation/technotes/tn3137-on-mac-keychains), [LSFileQuarantineEnabled](https://developer.apple.com/documentation/bundleresources/information-property-list/lsfilequarantineenabled), [Sequoia news](https://developer.apple.com/news/?id=saqachfa), [WWDC22 10096](https://developer.apple.com/videos/play/wwdc2022/10096/), DTS forum threads [666452](https://developer.apple.com/forums/thread/666452) and [98484](https://developer.apple.com/forums/thread/98484).
- Sparkle [`SUUpdateValidator.m`](https://github.com/sparkle-project/Sparkle/blob/2.x/Sparkle/SUUpdateValidator.m) and [sparkle-cli](https://sparkle-project.org/documentation/sparkle-cli/).
- [Homebrew 5.0](https://brew.sh/2025/11/12/homebrew-5.0.0/): of 2287 casks that download from GitHub Releases, 400 fail Gatekeeper.
- go-keyring [`keyring_darwin.go`](https://github.com/zalando/go-keyring/blob/master/keyring_darwin.go), GitHub CLI [`go.mod`](https://github.com/cli/cli/blob/trunk/go.mod).
- Apps without a certificate that were read: Min, MarkText ([issue 2983](https://github.com/marktext/marktext/issues/2983)), Alacritty, [HostsX](https://github.com/ZzzM/HostsX) and AeroSpace. None of the Electron apps among them updates quietly.
