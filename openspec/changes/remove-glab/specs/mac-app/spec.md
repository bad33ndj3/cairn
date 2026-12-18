# Spec Delta

## MODIFIED Requirements

### Requirement: Start from Finder
The system SHALL work when Finder starts it, with a `PATH` of only `/usr/bin:/bin:/usr/sbin:/sbin`.

#### Scenario: Sign in from Finder
- **WHEN** the app starts from Finder
- **THEN** the start screen offers "Sign in with GitLab"
- **AND** cairn looks for no other program on the computer, and no message asks to install one

#### Scenario: Open a merge request from Finder
- **WHEN** the user is signed in and Finder starts the app
- **THEN** a link to a merge request on gitlab.com opens, in the same way as with `npm start`

#### Scenario: Login from `npm start`
- **WHEN** the user signed in with `npm start`, and then opens the app on the same data folder
- **THEN** the app is signed in too, or asks once to sign in when the computer cannot read the stored login
