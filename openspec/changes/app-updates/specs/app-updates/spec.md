# Spec Delta

## Purpose

Lets the Mac app get new versions of cairn without a terminal and without nagging, while the user stays signed in.

## ADDED Requirements

### Requirement: Make a release from a tag
The system SHALL make a release from a version tag on GitHub, with no step on a Mac. The release holds the signed app as a zip and a feed file with the version, the address of the zip, its size and its SHA-256 checksum.

#### Scenario: Tag of a new version
- **WHEN** a maintainer pushes the tag `v0.2.1` and `package.json` says `0.2.1`
- **THEN** a GitHub Release `v0.2.1` appears with the zip and the feed file
- **AND** the app in the zip is signed with the certificate of the project

#### Scenario: Tag and version differ
- **WHEN** a maintainer pushes the tag `v0.2.1` and `package.json` says `0.2.0`
- **THEN** the job fails and says why
- **AND** no release is published

#### Scenario: Certificate is missing
- **WHEN** the job runs without the signing secrets
- **THEN** the job fails and says which secret is missing
- **AND** no release is published

### Requirement: Same signer for every release
The system SHALL sign every release with the same certificate, so macOS sees each release as the same app.

#### Scenario: Two releases
- **WHEN** the signatures of two releases are compared
- **THEN** both name the same signer and the same app identifier
- **AND** neither depends on the files of one build

### Requirement: Look for a new version quietly
A release build SHALL look for a newer version in the background: shortly after the start, then every six hours while it runs, and when the user chooses "Check for Updates…". Looking SHALL never open a dialog or notification, take the focus, or bounce the Dock icon.

#### Scenario: Newer version exists
- **WHEN** a release build runs and the feed names a higher version
- **THEN** cairn downloads it in the background
- **AND** the user sees nothing while it downloads

#### Scenario: Already the newest
- **WHEN** the feed names the running version or a lower one
- **THEN** cairn downloads nothing and shows nothing

#### Scenario: No connection
- **WHEN** the computer is offline during a check
- **THEN** cairn shows nothing and tries again at the next check
- **AND** the review on the screen keeps working

#### Scenario: Feed missing or broken
- **WHEN** the feed file cannot be found, or is not valid
- **THEN** cairn shows nothing and tries again at the next check

#### Scenario: Download stops halfway
- **WHEN** the connection is lost while a version downloads
- **THEN** nothing is installed, and the next check starts the download again

### Requirement: Local builds never look
The system SHALL look for updates only in a release build. A build made with `npm run mac`, `npm start` and every test SHALL make no request for updates.

#### Scenario: Build from a checkout
- **WHEN** the user opens a build made with `npm run mac`
- **THEN** cairn makes no request for updates
- **AND** "Check for Updates…" says that this build gets no updates, and links to the release page

### Requirement: Install only a genuine release
The system SHALL install a downloaded version only when its size and checksum match the feed and it is signed by the same signer as the running app. Otherwise it SHALL install nothing and keep the running version.

#### Scenario: Checksum does not match
- **WHEN** the downloaded zip has another checksum or size than the feed says
- **THEN** cairn throws the download away and installs nothing

#### Scenario: Another signer
- **WHEN** the downloaded app is signed by another certificate, or ad hoc
- **THEN** cairn installs nothing and keeps the running version

### Requirement: Installed at the next start
The system SHALL install a downloaded version the next time the user opens cairn. It SHALL say once, in a quiet line in the window, that the version is ready, with "Restart now". It SHALL never restart by itself.

#### Scenario: Version ready
- **WHEN** a version has been downloaded and checked
- **THEN** a quiet line says "cairn 0.2.1 is ready. It starts the next time you open cairn." with "Restart now"
- **AND** the line stays until the user closes it or restarts

#### Scenario: Next start
- **WHEN** the user quits cairn and opens it again after a version was downloaded
- **THEN** the new version runs
- **AND** stored reviews, pending comments and text the user typed are still there

#### Scenario: Restart now
- **WHEN** the user clicks "Restart now"
- **THEN** cairn closes, installs the version and opens again
- **AND** stored reviews, pending comments and text the user typed are still there

#### Scenario: Install fails at the start
- **WHEN** the downloaded version cannot be installed when cairn starts
- **THEN** the old version opens as normal
- **AND** the next check tries again

### Requirement: Login stays after an update
The system SHALL keep the user signed in after an update from one release to the next, without a question from macOS about the keychain.

#### Scenario: Release to release
- **WHEN** cairn updates from one release to the next
- **THEN** the user is still signed in
- **AND** macOS does not ask for access to the keychain

#### Scenario: First release after an own build
- **WHEN** the user replaces a build made with `npm run mac` by a release
- **THEN** macOS may ask once for access to the keychain
- **AND** when the user does not allow it, cairn asks to sign in again, and stored reviews and pending comments stay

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
The system SHALL explain in the README how to install a release the first time, and what macOS asks then.

#### Scenario: First download
- **WHEN** a user downloads the first release in the browser and opens it
- **THEN** the README says that macOS blocks it once, and how to allow it in System Settings, Privacy & Security
- **AND** later updates install without this step
