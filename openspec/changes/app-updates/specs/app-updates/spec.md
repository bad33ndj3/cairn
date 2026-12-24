# Spec Delta

## Purpose

Lets the Mac app get new versions of cairn without a terminal, without a certificate and without nagging, while the user stays signed in.

## ADDED Requirements

### Requirement: Make a release from a tag
The system SHALL make a release from a version tag on GitHub, with no step on a Mac. The release holds the app as a zip and a feed file with the version, the address of the zip, its size and its SHA-256 checksum.

#### Scenario: Tag of a new version
- **WHEN** a maintainer pushes the tag `v0.2.1` and `package.json` says `0.2.1`
- **THEN** a GitHub Release `v0.2.1` appears with, for Apple silicon and for Intel, the zip, the feed file and a disk image
- **AND** the size and checksum in each feed match its zip
- **AND** each disk image holds cairn and a link to Applications, under a name without the version, so a link to the latest one stays the same

#### Scenario: Tag and version differ
- **WHEN** a maintainer pushes the tag `v0.2.1` and `package.json` says `0.2.0`
- **THEN** the job fails and says why
- **AND** no release is published

### Requirement: No certificate
The system SHALL make releases without any certificate, not even a self-signed one. A release SHALL be ad hoc signed, as a local build is, and the release job SHALL need no signing secret.

#### Scenario: No certificate
- **WHEN** the release job builds the app
- **THEN** it uses no certificate and no secret besides the token GitHub gives every job
- **AND** the app in the zip is ad hoc signed and passes a strict check of its signature

### Requirement: Look for a new version quietly
A release build SHALL look for a newer version in the background: one minute after the start, then every six hours while it runs, and when the user chooses "Check for Updates…". Looking SHALL never open a dialog or notification, take the focus, or bounce the Dock icon.

#### Scenario: Newer version exists
- **WHEN** a release build runs and the feed names a higher version
- **THEN** cairn downloads it in the background into its own data folder
- **AND** the user sees nothing while it downloads

#### Scenario: Already the newest
- **WHEN** the feed names the running version or a lower one
- **THEN** cairn downloads nothing and shows nothing

#### Scenario: No connection
- **WHEN** the computer is offline during a check
- **THEN** cairn shows nothing and tries again at the next check
- **AND** the review on the screen keeps working

#### Scenario: Feed missing or broken
- **WHEN** the feed file cannot be found, is not valid, or points to a zip outside the releases of the project
- **THEN** cairn downloads nothing, shows nothing and tries again at the next check

#### Scenario: Download stops halfway
- **WHEN** the connection is lost while a version downloads
- **THEN** nothing is installed, and the next check starts the download again

### Requirement: Local builds never look
The system SHALL look for updates only in a release build. A build made with `npm run mac`, `npm start` and every test SHALL make no request for updates.

#### Scenario: Build from a checkout
- **WHEN** the user opens a build made with `npm run mac`
- **THEN** cairn makes no request for updates
- **AND** "Check for Updates…" says that this build gets no updates, and links to the release page

### Requirement: Update only in Applications
The system SHALL install updates only into the app in `/Applications` that is running. When cairn runs from another place, or cannot write there, it SHALL make no request for updates.

#### Scenario: Not in Applications
- **WHEN** a release build runs from the Downloads folder or another place outside `/Applications`
- **THEN** cairn makes no request for updates
- **AND** "Check for Updates…" says to move cairn to Applications first

#### Scenario: Cannot write to Applications
- **WHEN** the user's account may not change the app in `/Applications`
- **THEN** cairn downloads nothing
- **AND** "Check for Updates…" says that cairn cannot update itself there, and links to the release page

### Requirement: Install only an intact release
The system SHALL install a downloaded version only when its size and SHA-256 match the feed, and the unpacked app passes a strict check of its signature with the identifier `app.cairn` and the version of the feed. Otherwise it SHALL throw the download away, install nothing and keep the running version.

#### Scenario: Wrong checksum
- **WHEN** the downloaded zip has another checksum or size than the feed says
- **THEN** cairn throws the download away and installs nothing
- **AND** "Check for Updates…" says that cairn could not install the update

#### Scenario: Damaged or other app
- **WHEN** the unpacked app fails the check of its signature, has another identifier, or has another version than the feed
- **THEN** cairn installs nothing and keeps the running version

### Requirement: Own updater replaces the app when cairn quits
The system SHALL install a downloaded version itself when the user quits cairn, by putting the new app in the place of the old one in `/Applications`. It SHALL say once, in a quiet line in the window, that the version is ready, with "Restart now". It SHALL never restart by itself. macOS SHALL ask nothing during the swap.

#### Scenario: Version ready
- **WHEN** a version has been downloaded and checked
- **THEN** a quiet line says "cairn 0.2.1 is ready. It starts the next time you open cairn." with "Restart now"
- **AND** the line stays until the user closes it or quits

#### Scenario: Next start
- **WHEN** the user quits cairn after a version was downloaded, and opens it again
- **THEN** the new version runs
- **AND** stored reviews, pending comments and text the user typed are still there

#### Scenario: Restart now
- **WHEN** the user clicks "Restart now"
- **THEN** cairn closes, the new version takes its place, and cairn opens again
- **AND** stored reviews, pending comments and text the user typed are still there

#### Scenario: No question from macOS
- **WHEN** cairn replaces itself in `/Applications`
- **THEN** macOS shows no dialog about App Management, Gatekeeper or the keychain
- **AND** the new app carries no quarantine mark

#### Scenario: Swap fails
- **WHEN** the new app cannot take the place of the old one
- **THEN** the old version stays in `/Applications` and opens as normal
- **AND** the next check tries again

#### Scenario: Swap keeps failing
- **WHEN** the same version could not take the place of the old one twice
- **THEN** cairn does not download it again by itself
- **AND** a quiet line says that it could not be installed, with a link to the release page
- **AND** "Check for Updates…" tries again, and so does a newer version

### Requirement: Login key in the keychain through security
On macOS, the system SHALL keep the key of the stored login as an item in the login keychain that `/usr/bin/security` creates and reads. The login itself SHALL stay a file in the data folder, encrypted with that key. The key and the tokens SHALL never appear in the arguments of a process or in a log.

#### Scenario: Keychain through security
- **WHEN** the user signs in for the first time
- **THEN** cairn stores a random key with `/usr/bin/security`, passing it on standard input
- **AND** the data folder holds only the encrypted login, with mode 600

#### Scenario: No prompt after update
- **WHEN** cairn updates from one release to the next, and the new build has another ad hoc signature
- **THEN** the user is still signed in
- **AND** macOS does not ask for access to the keychain

#### Scenario: Keychain not available
- **WHEN** `security` cannot store or read the key, for example because the keychain is missing
- **THEN** cairn says that it cannot store the login safely, as today
- **AND** stored reviews and pending comments stay

### Requirement: Move the old login once
The system SHALL move a login that `safeStorage` stored to the keychain through `security` the first time a new version starts, and then delete the old file.

#### Scenario: Migration from safeStorage
- **WHEN** a new version starts and finds only a login stored with `safeStorage`
- **THEN** it reads that login, stores it as above, and deletes the old file
- **AND** the user is still signed in

#### Scenario: Old login cannot be read
- **WHEN** the old login cannot be read, for example because the user refused the question of macOS
- **THEN** cairn deletes the old file and asks to sign in again
- **AND** stored reviews and pending comments stay

### Requirement: Say what happened only when asked
The system SHALL show the state of updates when the user chooses "Check for Updates…": up to date, downloading, ready, or could not check. When it could not check or install, it SHALL give one link to the release page.

#### Scenario: Up to date
- **WHEN** the user chooses "Check for Updates…" and no newer version exists
- **THEN** the quiet line says "cairn 0.2.1 is up to date" and goes away by itself

#### Scenario: Could not check
- **WHEN** the user chooses "Check for Updates…" and the check fails
- **THEN** the quiet line says that cairn could not look for updates
- **AND** it links to the release page, which opens in the browser

### Requirement: The check sends no personal data
A check for updates SHALL ask only `github.com` for the feed file and the zip. It SHALL send no login, no address of GitLab, and no data of a merge request.

#### Scenario: What leaves the computer
- **WHEN** cairn looks for updates
- **THEN** the only requests go to `github.com` and the download host it sends to
- **AND** they hold no token, cookie, GitLab address or review data

### Requirement: First install is explained
The system SHALL explain in the README and on the page of each release how to install a release the first time, and what macOS asks then.

#### Scenario: First download
- **WHEN** a user downloads the first release in the browser and opens it
- **THEN** the README says to move it to Applications first, that macOS blocks it once, and how to allow it in System Settings, Privacy & Security
- **AND** later updates install without this step

#### Scenario: Release page
- **WHEN** a user opens the page of a release
- **THEN** it starts with a link to the newest disk image for Apple silicon and for Intel, how to see which Mac it is, the oldest macOS that works, and how to allow cairn once
- **AND** the list of changes follows
