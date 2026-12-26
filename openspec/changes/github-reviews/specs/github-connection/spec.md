# Spec Delta

## Purpose

Lets a user connect cairn to github.com with as little access as reviewing needs, without a secret in the app, and shows honestly which part of GitHub cairn can see.

## ADDED Requirements

### Requirement: Sign in with a code
The system SHALL let the user sign in to github.com by typing a short code on the website of GitHub. The code SHALL be on the screen in large type, with a button that copies it. cairn SHALL ask for no password, and SHALL have no secret of its own in the app.

#### Scenario: Choose the service
- **WHEN** the user chooses "Add another account"
- **THEN** the system asks "GitLab" or "GitHub", and nothing opens before the user chooses

#### Scenario: Sign in
- **WHEN** the user chooses GitHub, and then "Copy the code and open GitHub"
- **THEN** the code is on the clipboard, the browser opens `github.com/login/device`, and the code stays on the screen of cairn
- **AND** after the user pastes the code and allows cairn, the account is in cairn without another click, also after a restart

#### Scenario: Which account in the browser
- **WHEN** the code is on the screen
- **THEN** the system says that the browser may be signed in to GitHub as someone else, and that the account in the browser is the one that cairn gets
- **AND** it offers "Copy the address", for a private window

#### Scenario: Code that somebody else sends
- **WHEN** the code is on the screen
- **THEN** the system says: "Only type a code that you see in cairn. Never type a code that somebody sends you."

#### Scenario: Code that is too old
- **WHEN** the user does not use the code within the time that GitHub gives
- **THEN** the system says that the code is too old, and offers a new one
- **AND** the accounts that were there stay signed in

#### Scenario: The user refuses or stops
- **WHEN** the user refuses in the browser, or chooses "Stop" in cairn
- **THEN** no login is stored, and cairn stops asking GitHub about this code

#### Scenario: No connection while waiting
- **WHEN** the connection is gone for a moment while the code is on the screen
- **THEN** cairn keeps the code, says that GitHub does not answer, and goes on when the connection is back

#### Scenario: This account is already here
- **WHEN** the browser gives an account that is already in cairn
- **THEN** the system says so and shows how to get to another one, as for GitLab

### Requirement: Stay signed in, and sign out
The system SHALL renew the login by itself while the user works. A login that ends SHALL NOT change another account. Signing out SHALL end the login at GitHub as well as on this computer.

#### Scenario: Login that is renewed
- **WHEN** the login is too old and several questions go out at the same moment
- **THEN** it is renewed once, and every question gets its answer

#### Scenario: Not used for a long time
- **WHEN** GitHub no longer renews the login, for example after half a year without cairn
- **THEN** the system asks to sign in again as that account, and unsent texts are still there

#### Scenario: Answer lost while renewing
- **WHEN** GitHub renews the login and the answer does not arrive
- **THEN** the system asks to sign in again when the old login does not work anymore, and no text is lost

#### Scenario: Sign out
- **WHEN** the user signs out of a GitHub account
- **THEN** the login is removed from this computer, and cairn asks GitHub to end it
- **AND** when GitHub does not take that request, the system says so and gives the page on github.com where the user can end it
- **AND** the other accounts stay signed in

#### Scenario: A login goes to one service only
- **WHEN** there is an account on GitLab and one on GitHub
- **THEN** no request to one service has the login of the other, and no picture, log or link gets a login at all

### Requirement: Show what cairn can see
GitHub shows an app only the private repositories of accounts and organisations that added the app. The system SHALL name the accounts and organisations that it can see, and SHALL say that others are not in the list. It SHALL NOT say that nothing waits for the user when it cannot see everything.

#### Scenario: Below the list
- **WHEN** the list of a GitHub account is there
- **THEN** below it stands "cairn sees private pull requests of: robin, parcels. Is one missing? Add it on GitHub.", and the last part opens the page of GitHub where the user adds the app

#### Scenario: Empty list
- **WHEN** no pull request needs this account
- **THEN** the system says "Nothing waits for you in the places that cairn can see.", with the same line below it

#### Scenario: Nothing added yet
- **WHEN** the user has just signed in, and no account or organisation added the app
- **THEN** the system says that cairn can only see public repositories now, and offers "Add repositories on GitHub"

#### Scenario: The owner must approve
- **WHEN** the user opens the page of GitHub for an organisation where only an owner may add an app
- **THEN** cairn has said before that an owner of the organisation may have to approve it, and that the list shows nothing of that organisation until then
- **AND** the organisation appears after the approval, at the next check and without signing in again

#### Scenario: Only some repositories
- **WHEN** an organisation added the app for some of its repositories
- **THEN** its name in the line says "some repositories"

#### Scenario: GitHub does not say it
- **WHEN** the list arrives, but GitHub does not answer the question what cairn can see
- **THEN** the list shows, and the line says that cairn does not know now which places it can see

#### Scenario: Link that cairn cannot open
- **WHEN** the user opens a link to a pull request and GitHub says "not found"
- **THEN** the system says that it does not exist, or that cairn was not added there, and offers both "Open on GitHub" and "Add repositories on GitHub"

### Requirement: Never more than GitHub allows
The system SHALL follow the limits that GitHub sends, which count for the user and all their programs together. It SHALL send at most 6 questions at once for each account, and one request that writes at a time.

#### Scenario: Too many requests
- **WHEN** GitHub says that there are too many requests
- **THEN** cairn sends nothing for this account before the time that GitHub gives, says so in the status bar, and what is on the screen stays readable
- **AND** other accounts go on

#### Scenario: Little room left
- **WHEN** less than 40% of what GitHub allows in this hour is left
- **THEN** cairn stops reading ahead, and below 15% it checks the list only when the user asks
- **AND** what the user opens still loads

#### Scenario: A part of an answer
- **WHEN** GitHub gives only a part of an answer, with an error beside it
- **THEN** cairn never shows that part as the whole
