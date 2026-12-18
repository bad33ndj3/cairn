# Design

## Context

cairn is built by Vite into `dist/`. Only `electron` and the built-in parts of Node.js stay outside it, and the database is the built-in `node:sqlite`. So the app needs no `node_modules` and no native parts. See `proposal.md` for the scope.

## Goals / Non-Goals

**Goals:**

- One command builds the app, one command installs it.
- Few dependencies.
- No loss of data, and no change to the system of the user.

**Non-Goals:**

- Updates, a release for other people, other systems.

## Decisions

### 1. No packaging tool: a script of 100 lines

```text
npm run mac
  ├─ npm run build                      dist/
  ├─ copy Electron.app ─▶ out/cairn.app
  ├─ add dist/ and a small package.json
  ├─ icon: logo ─▶ PNG ─▶ sips ─▶ iconutil ─▶ cairn.icns
  ├─ name: Info.plist and the helper programs
  ├─ fuses (@electron/fuses)
  └─ codesign --sign -                  (ad hoc)
```

The usual tools were looked at. [`@electron/packager`](https://github.com/electron/packager) has 17 direct dependencies, `electron-builder` and Forge have more, and all three do much that a copy for one Mac does not need: other systems, installers, notarizing. The steps above are what [Electron's own guide](https://www.electronjs.org/docs/latest/tutorial/application-distribution) describes for a manual distribution: copy `Electron.app`, put the app in `Contents/Resources/app`, and rename it.

The tools of macOS do the rest: `plutil`, `sips`, `iconutil`, `codesign`. The one package is [`@electron/fuses`](https://github.com/electron/fuses), which has no dependencies. Flipping a fuse by hand means patching bytes in the program, and the package is the supported way.

The app is not packed into an `app.asar` file. That would need `@electron/asar` and its dependencies. It would only help the two fuses that check the `asar` file, and cairn is built from source by the user, on their own computer.

### 2. Fuses

[Fuses](https://www.electronjs.org/docs/latest/tutorial/fuses) are switches inside the Electron program that cannot be changed after signing. These are turned off:

- `RunAsNode`: no `ELECTRON_RUN_AS_NODE`, so the program cannot be used as plain Node.js.
- `EnableNodeOptionsEnvironmentVariable`: no `NODE_OPTIONS`.
- `EnableNodeCliInspectArguments`: no `--inspect`.
- `GrantFileProtocolExtraPrivileges`: cairn loads from `cairn://`, never from `file://`.

Left as they are: the two `asar` fuses (see decision 1) and cookie encryption (cairn stores no cookies, and it would add a keychain item).

The built app has one consequence: Playwright cannot start it with `_electron.launch`, because that needs `--inspect`. The tests of the app therefore start it themselves and connect with the Chromium debugging port, which the fuses do not touch. A second build, with `CAIRN_MAC_INSPECT=1`, keeps `--inspect` on. It exists only so that the whole existing suite can run on a packaged app (`CAIRN_APP`).

### 3. Same name, same data folder

Electron keeps the data of an app in the [`userData`](https://www.electronjs.org/docs/latest/api/app#appgetpathname) folder, which is the application support folder plus the name of the app. The name comes from the `name` in the `package.json` of the app. The script writes the same name, `cairn`, so `npm start` and the app use `~/Library/Application Support/cairn`. The SQLite file and the pending comments are in it, and nothing needs to be moved.

Because of this, `npm start` and the app must not run together. The lock of decision 5 stops that.

### 4. The login file may need one new sign-in

The login is in a file in that folder. [`safeStorage`](https://www.electronjs.org/docs/latest/api/safe-storage) encrypts it with a key from the keychain of macOS. Two things can happen the first time the app reads it, and both were **not tried**, because that would use the real keychain of the user:

- macOS asks if the app may use the key. The key was made for the Electron program of `npm start`, and the app has another code signature.
- The key is not found, and the file cannot be read.

In both cases cairn already does the right thing: an unreadable login is the same as no login. The user signs in again, and reviews and pending comments stay. That is tested with a fake keychain (`--use-mock-keychain`), the same way as the other tests.

An ad hoc signature is only a checksum of the files. It changes with every build, so macOS may ask again after each `npm run mac`. A stable certificate would stop that, but it means putting a certificate in the keychain of the user. That is left to the user (see the open question in `proposal.md`).

### 5. Finder and the `PATH`

A program that Finder starts gets `/usr/bin:/bin:/usr/sbin:/sbin`. cairn already did two things for this, and they now have a test with that environment:

- The sign-in with cairn itself (`oauth.ts`) uses `fetch` and a small web server on `127.0.0.1`. It does not start `glab`, so it does not need the `PATH`.
- `glab.ts` looks in the `PATH`, then in the usual folders (`/opt/homebrew/bin`, the Nix profile, `~/.local/bin` and others), and last asks the login shell for its `PATH`. When all of this fails, the screen says that `glab` is not found and shows `brew install glab`.

The change `remove-glab` removes `glab.ts`. Then the app looks for no program at all, and the Finder `PATH` no longer matters.

### 6. One copy for each data folder

`requestSingleInstanceLock()` is [per `userData` folder](https://www.electronjs.org/docs/latest/api/app#apprequestsingleinstancelockadditionaldata), and cairn sets that folder from `CAIRN_USER_DATA` before it asks for the lock. So tests and agents that give each copy its own folder still run side by side, and two copies of the same folder cannot send the same text twice.

When the Dock icon of a running app is clicked, macOS only activates it. Only a start from a terminal or with `open -n` makes a second process. On such a start the open window is now shown and focused, and the app is brought to the front with `app.focus({ steal: true })`. A hidden window of a test stays hidden.

### 7. Icon

The logo is `assets/icon.svg`, the same file as the design, with its own margin: the shape is 824 of the 1024 pixels, which is the grid of macOS. So the script does not add a margin. `assets/icon-small.svg` has the plate and the simple drawing of the logo for 16 pixels. The script draws both with Electron itself, because `sips` cannot read SVG, and makes the other sizes with `sips`.

`npm start` runs the plain Electron program. It sets the Dock icon from `assets/icon.png`, the same drawing as a PNG, because Electron cannot read SVG there.

## Risks / Trade-offs

- A new Electron version may add fuses or change the folders of `Electron.app`. The script then fails loudly, because a rename does not find its file.
- The keychain question of decision 4 is open until the user has tried it.
- The app is as large as Electron itself, about 270 MB. Removing languages would save a few MB. Not worth the risk.
