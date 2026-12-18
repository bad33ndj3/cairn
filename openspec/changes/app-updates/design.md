# Design

## Context

See `proposal.md` for why. Today:

- `scripts/mac-app.mjs` copies Electron 45.8.1 into `out/cairn.app`, flips the fuses and signs it ad hoc with `codesign --sign -`. The app identifier is `app.cairn`. The version comes from `package.json`, which says `0.1.0`. There are no tags and no GitHub Releases yet.
- The login is a file in the data folder. `src/main/vault.ts` encrypts it with Electron's `safeStorage`, whose key is in the keychain of macOS. An unreadable login is treated as no login: the user signs in again, and reviews and pending comments stay. The `mac-app` change tested that with a fake keychain only.
- The repository is public on GitHub. `.github/workflows/check.yml` runs on pull requests with read rights only, and has a job on `macos-latest`.
- No Apple Developer account is in use.

Words used below:

- **Signature**: data that `codesign` adds to the app. It proves the files were not changed since signing, and it can name who signed.
- **Designated requirement**: the rule inside a signature that says "if you see me again, here's how you tell it's really me". macOS uses it to know that a new build is the same app.
- **Quarantine**: a mark that the browser puts on a downloaded file. Gatekeeper, the guard of macOS for downloaded apps, checks only files with this mark.
- **Notarization**: Apple scans an app signed with a Developer ID and gives it a ticket. Gatekeeper then opens it without a block.
- **Feed**: a small JSON file that says which version is the newest and where its zip is.

## Goals / Non-Goals

**Goals:**

- One cause, one fix: a stable signature solves both the keychain question and the updater.
- No new npm dependency and no server of our own.
- Every step that can fail is checked before the code around it is written.

**Non-Goals:**

- Signing or testing on the owner's real keychain during planning.
- A release process for other systems.

## Decisions

### 1. The root cause: ad hoc signatures change with every build

An ad hoc signature has a designated requirement, but [it is tied to that one build](https://developer.apple.com/documentation/technotes/tn3127-inside-code-signing-requirements): "Ad hoc signed code … has a DR but it's tied to that specific version of the code." Two things in cairn depend on the designated requirement:

1. **The keychain.** Electron says about `safeStorage` that ["without a valid, consistent signature, macOS may not recognize different builds of your app as the same application, which can cause the Keychain to re-prompt the user for permission on every update"](https://github.com/electron/electron/blob/v45.8.1/docs/api/safe-storage.md). The same warning is in [its guide to code signing](https://github.com/electron/electron/blob/v45.8.1/docs/tutorial/code-signing.md#macos-apis-that-require-code-signing).
2. **The updater.** Electron's [`autoUpdater`](https://github.com/electron/electron/blob/v45.8.1/docs/api/auto-updater.md) says: "Your application must be signed for automatic updates on macOS. This is a requirement of `Squirrel.Mac`." No document says exactly what it checks. The source does. Electron 45.8.1 pins Squirrel.Mac at commit [`fffea30`](https://github.com/electron/electron/blob/v45.8.1/DEPS). At that commit, Squirrel [reads the designated requirement of the running app](https://github.com/Squirrel/Squirrel.Mac/blob/fffea30e4a339a7f7d69a3391314b72548d209bd/Squirrel/SQRLCodeSignature.m#L78-L80) and [accepts a downloaded app only when it meets that requirement](https://github.com/Squirrel/Squirrel.Mac/blob/fffea30e4a339a7f7d69a3391314b72548d209bd/Squirrel/SQRLCodeSignature.m#L127). With an ad hoc signature the requirement is the checksum of the running build, so every new build is refused.

So the fix is the same for both: **sign every release with one stable certificate.** The designated requirement then names the certificate and the identifier `app.cairn`, not the checksum of one build.

### 2. Options compared

| Option | Terminal | Nagging | Signing needed | Login (keychain) | Cost |
| --- | --- | --- | --- | --- | --- |
| A. cairn says a new version exists and opens the release page | No | Yes, every version | None | Asks again every version, unless signed as in decision 1 | Free |
| B. GitHub Releases and Electron's built-in updater | No | No | One stable certificate | Asks at most once | Free, or 99 USD a year for a Developer ID |
| C. Homebrew cask in an own tap | Yes, `brew upgrade` | No | None in an own tap | Asks again every version, unless signed | Free |

**A** is the least code, but each update is a browser download. The download gets the quarantine mark. An app that is not notarized is then blocked, and since macOS Sequoia [the user must allow it in System Settings, Privacy & Security](https://developer.apple.com/news/?id=saqachfa), for every new version. Then the user drags it to `/Applications` by hand. That fails "not annoying".

**C** needs a terminal for every update, which fails the first rule. Homebrew also [deprecated `--no-quarantine`](https://brew.sh/2025/11/12/homebrew-5.0.0/) and will disable casks in the main tap that fail Gatekeeper.

**B is chosen.** The updater is part of Electron, so there is no new dependency. It downloads in the background, and [a downloaded update "will always be applied the next time the application starts"](https://github.com/electron/electron/blob/v45.8.1/docs/api/auto-updater.md), so cairn never has to ask for a restart. Squirrel [removes the quarantine mark](https://github.com/Squirrel/Squirrel.Mac/blob/fffea30e4a339a7f7d69a3391314b72548d209bd/Squirrel/SQRLInstaller.m#L655-L670) from the update it installs, so Gatekeeper only checks the first install. A stays as the fallback: when an update cannot be checked or installed, the user can ask, and cairn shows a link to the release page.

### 3. A self-signed certificate first, Developer ID later

A self-signed certificate is made by the owner in [Keychain Access](https://support.apple.com/guide/keychain-access/create-self-signed-certificates-kyca8916/mac), for free. It gives a stable designated requirement, which is what decision 1 needs. It does not give notarization: [notarization needs a Developer ID certificate](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution), and that needs the [Apple Developer Program, 99 USD per membership year](https://developer.apple.com/programs/enroll/).

What each choice gives:

```text
                     first install          updates            keychain
self-signed          blocked once, allow    silent             asks at most once
                     in Privacy & Security
Developer ID +       opens after the        silent             asks at most once
notarized            normal first question
```

For one owner, the one block at the first install is acceptable. For other people it is not, and then the Developer ID is worth paying for. This is an open question in `proposal.md`.

**Not verified yet**, and therefore the first group of tasks:

- That Squirrel accepts an update signed with a self-signed certificate. The code in decision 1 checks the designated requirement only, and does not ask for a trusted certificate. But no test of ours has run it.
- That the keychain stops asking with a self-signed certificate. TN3127 says the keychain and privacy checks use the designated requirement. It does not say that a self-signed certificate is enough, and such a certificate has no Team ID.

- That a first install from a browser download, moved to `/Applications` and allowed once, can update itself. macOS may run a downloaded app that was not moved from a hidden read-only copy, and the updater may not be able to replace that.
- That `npm start` on the same data folder does not make macOS ask again for the release. Plain Electron has another signature, and it uses the same login file.

If one of the first two fails, the answer is a Developer ID. The rest of the plan stays the same.

Moving to another certificate later breaks the chain once. The new release has another designated requirement, so the old app refuses it. The user then downloads that one release by hand, the same as the first install.

### 4. The feed is a file in each release

The updater reads a [static feed in JSON](https://github.com/Squirrel/Squirrel.Mac/blob/fffea30e4a339a7f7d69a3391314b72548d209bd/README.md#update-file-json-format) when it is called with `serverType: 'json'`. Squirrel [compares `currentRelease` with the running version as numbers](https://github.com/Squirrel/Squirrel.Mac/blob/fffea30e4a339a7f7d69a3391314b72548d209bd/Squirrel/SQRLUpdater.m#L340-L359), and never goes down. Each entry [may carry `sha256` and `size`, and a download that does not match is thrown away](https://github.com/electron/electron/blob/v45.8.1/docs/api/auto-updater.md).

Every release gets two files:

```text
cairn-0.2.1-darwin-arm64.zip
cairn-darwin-arm64.json      {"currentRelease": "0.2.1",
                              "releases": [{"version": "0.2.1",
                                            "updateTo": {"version": "0.2.1", "name": "0.2.1",
                                                         "url": ".../cairn-0.2.1-darwin-arm64.zip",
                                                         "sha256": "…", "size": …, "pub_date": "…"}}]}
```

The app asks for `https://github.com/bad33ndj3/cairn/releases/latest/download/cairn-darwin-arm64.json`. GitHub [sends that address to the asset of the latest release](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases). The `url` inside points to the zip of that exact tag, so the feed and the zip always belong together.

Rejected:

- [update.electronjs.org](https://github.com/electron/update.electronjs.org), a free service of Electron that reads GitHub Releases. It would work, but it adds a service between cairn and GitHub that sees every check. Its rules also ask for code-signed builds, which is unclear for a self-signed certificate.
- [`update-electron-app`](https://www.electronjs.org/docs/latest/tutorial/updates). It "prompts the user with a native dialog". That is the nagging the owner does not want.

### 5. What the user sees

```text
start ─▶ wait 1 min ─▶ check ─▶ no newer version ─▶ nothing
                         │
                         ├─▶ offline or feed broken ─▶ nothing, try in 6 h
                         │
                         └─▶ download quietly ─▶ checksum and signer ok?
                                                   ├─ no  ─▶ nothing, try in 6 h
                                                   └─ yes ─▶ quiet line: "cairn 0.2.1 is ready.
                                                             It starts the next time you open cairn."
                                                             [Restart now] [×]
next start ─▶ Squirrel installs the new version ─▶ cairn opens as 0.2.1
```

- No dialog, no notification, no Dock badge, no sound. The quiet line sits in the window and does not move the review.
- "Restart now" calls `autoUpdater.quitAndInstall()`. cairn never restarts by itself. The screens save a draft on every change through main. A quit from the updater is different from a normal quit: [`before-quit` comes only after all windows are closed](https://github.com/electron/electron/blob/v45.8.1/docs/api/app.md#event-before-quit). So main first asks the window to finish its open saves, and only then calls `quitAndInstall()`.
- "Check for Updates…" in the app menu checks at once and shows the state in the same line, including "could not check" with a link to the release page. Without that menu choice, errors stay silent.
- Six hours is often enough for security releases of Electron, and rare enough that the requests do not matter.

### 6. Only main talks to the network, and only in a release build

All update code lives in `src/main`. Preload gives the screens three calls: read the state, "Restart now", and "open the release page". The screens get no address and no network access.

The release workflow writes the feed address into the small `package.json` inside the app. Only when that address is present does main start the updater. So `npm start`, `npm run mac`, `CAIRN_CHECK` and all tests never make a request for updates. The rule for the state and the timing is a pure function in `src/shared`, with tests beside it.

The requests go to `github.com` and the host it sends to. They carry no token or cookie. Updater requests [follow App Transport Security](https://github.com/electron/electron/blob/v45.8.1/docs/api/auto-updater.md), so they use HTTPS.

### 7. The release workflow

A new workflow, `.github/workflows/release.yml`, starts on a tag `v*`:

```text
tag v0.2.1
  ├─ check: tag equals the version in package.json, else stop
  ├─ ./setup && ./check          (the full check, as on a ready pull request)
  ├─ import the certificate into a temporary keychain
  ├─ npm run mac  with CAIRN_SIGN_IDENTITY and CAIRN_UPDATE_FEED
  ├─ codesign --verify --deep --strict, and the designated requirement names the certificate
  ├─ ditto -c -k --keepParent  ─▶ zip;  write the feed with sha256 and size
  └─ gh release create v0.2.1  zip + feed
```

- It runs on `macos-latest`, which is [Apple silicon (arm64)](https://docs.github.com/en/actions/reference/runners/github-hosted-runners). Standard runners are [free in public repositories](https://docs.github.com/en/billing/concepts/product-billing/github-actions).
- The certificate and its password are two GitHub Actions secrets. The job imports them into a temporary keychain, as [GitHub's guide for signing on macOS](https://docs.github.com/en/actions/how-tos/deploy/deploy-to-third-party-platforms/sign-xcode-applications) shows. Nothing secret is in the repository.
- Only this workflow has `contents: write`. `check.yml` stays read-only.
- `npm run mac` without those two variables works as today: ad hoc, no feed.

### 8. Versions

Squirrel compares `CFBundleShortVersionString`, which `scripts/mac-app.mjs` already fills from `package.json`. A release therefore starts with a version bump in a pull request, then the tag. The workflow refuses a tag that does not match.

### 9. Moving from today's app

The app in `/Applications` today is ad hoc signed. It has no feed and could not accept a signed update anyway. The owner installs the first release by hand, once. At its first start macOS may ask about the keychain, because the signer changed. If the owner refuses, cairn asks to sign in again, as it does today. Reviews and pending comments stay, because the data folder is the same (`~/Library/Application Support/cairn`).

## Risks / Trade-offs

- [A self-signed certificate is not enough for Squirrel or the keychain] → The first group of tasks checks this before anything else. If it fails, use a Developer ID.
- [The private key leaks] → Someone could sign a build that cairn accepts. They would still need to publish it as the latest release of the repository. Keep the key only in GitHub secrets and in the owner's keychain. Protect `v*` tags. On a leak: make a new certificate, and every user installs once by hand.
- [The certificate expires] → Keychain Access may give a short validity. It is not verified whether an expired self-signed certificate still passes Squirrel's check. Make it with a long validity, and check this in the first group of tasks.
- [A release breaks the data of an older version] → Squirrel never goes back. A newer version must open the data folder of the older ones. A broken release is fixed with a newer one.
- [Each update is a full zip of about 100 MB or more] → Acceptable for a few releases a month. Squirrel can do binary deltas, which is out of scope.
- [The feed address points to "latest"] → GitHub's latest release is ["the most recent non-prerelease, non-draft release"](https://docs.github.com/en/rest/releases/releases#get-the-latest-release). A pre-release or a draft is never installed by accident. A fix for an old line of versions would become "latest" by date, so release only from `main`.
- [The window tests cannot show Squirrel] → They test the quiet line with a fake state. The real update is checked by hand in the running app, in tasks 1 and 4.
