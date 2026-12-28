# Spec Delta

## MODIFIED Requirements

### Requirement: The account of an open merge request
A merge request SHALL belong to the account that opened it for as long as it is open. With two or more accounts, the band SHALL show the picture and the name of the account on every screen, always at the same place. With accounts on both services, the band SHALL also name the service. The system SHALL NOT change the account of an open merge request.

#### Scenario: Name on every screen
- **WHEN** there are two accounts and the user goes from the list to Settings and to a merge request as @robin
- **THEN** the band shows "@robin" at its right end, at the same place on each of them
- **AND** the status bar says "gitlab.com · @robin"

#### Scenario: Not a choice in a merge request
- **WHEN** the user reads a merge request as @robin
- **THEN** the name in the band is not a button, and its tooltip says that a merge request stays with the account that opened it, and that the list is the place to choose another one

#### Scenario: Narrow window
- **WHEN** the window is 700 px wide
- **THEN** the whole name is in the band, and the search gives way: it shows only its icon, and no words that are cut
- **AND** a screen reader still hears the name of the field, and a click still opens the search
- **AND** on the start screen it is still wide enough to type in

#### Scenario: Long name
- **WHEN** a user name is longer than the band has room for
- **THEN** its end is cut, its tooltip has all of it, and nothing else in the band moves out of the window

#### Scenario: Login ends while reading
- **WHEN** the login of @robin ends while !12 is open as @robin
- **THEN** the page stays readable and its unsent text stays, and the system asks to sign in again as @robin
- **AND** nothing is read or sent as @robin-home

#### Scenario: The same name on both services
- **WHEN** the user is @robin on GitLab and @robin on GitHub
- **THEN** the band says "@robin · GitLab" or "@robin · GitHub" on every screen, and so does each row in the choice of account
- **AND** with accounts on one service only, the band says "@robin", as before

### Requirement: Which account opens a link
A row of a list SHALL open with the account of that list. A link SHALL open with the account on the screen when that account is on the host of the link. When it is not, or when it has no access, the system SHALL ask which other signed-in accounts on that host can read it, and SHALL let the user choose. It SHALL NOT ask an account on another host. It SHALL NOT change the account by itself.

#### Scenario: The account on the screen has access
- **WHEN** the user pastes a link and the account on the screen can read it
- **THEN** it opens with that account, also when another account can read it too

#### Scenario: Another account has access
- **WHEN** @robin is on the screen and only @robin-home can read the link
- **THEN** the system says "@robin cannot open !12 in parcels/api" and "@robin-home can.", with the button "Open as @robin-home"
- **AND** nothing opens before the user chooses

#### Scenario: Several other accounts have access
- **WHEN** the account on the screen has no access and two others do
- **THEN** there is one button for each of them, with its name

#### Scenario: No account has access
- **WHEN** no account can read the link
- **THEN** the system says so and names every account that it tried

#### Scenario: An account that cannot answer
- **WHEN** the login of another account ended, or its service does not answer for it
- **THEN** the system names it and says that it could not look there, and does not say that it has no access

#### Scenario: Not a question of access
- **WHEN** the link does not open because there is no connection or because the login ended
- **THEN** no other account is asked

#### Scenario: Back while it opens
- **WHEN** the user chooses "Open as @robin-home", GitLab is slow, and the user goes back before the answer
- **THEN** the late answer changes nothing on the screen, and the name in the band is still @robin

#### Scenario: Back to the list
- **WHEN** the user opened a link as @robin-home from the list of @robin, and goes back
- **THEN** the list is still the one of @robin

#### Scenario: Link of the other service
- **WHEN** the account on the screen is @robin on GitLab, and the user pastes a link to a pull request that @robin-home on GitHub can read
- **THEN** the system says "This link is on GitHub.", with the button "Open as @robin-home"
- **AND** nothing opens before the user chooses, and GitLab gets no request about it

#### Scenario: No account on that service
- **WHEN** the user pastes a link to github.com and no account there is signed in
- **THEN** the system offers to sign in to GitHub, and opens the pull request after that
- **AND** the pasted link stays in the field
