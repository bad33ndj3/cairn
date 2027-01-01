# Spec Delta

## Purpose

Lets a reviewer who has a few merge requests open go from one to the other, without going through the list.

## ADDED Requirements

### Requirement: Off is the app of today
The system SHALL have no tabs, no keys for tabs, no extra request and nothing extra stored while the switch "Tabs for merge requests" is off.

#### Scenario: The switch is off
- **WHEN** the user never turned the switch on, or turned it off again
- **THEN** the band has the same parts at the same places as without this change
- **AND** Ctrl+Tab, Cmd+W, and Cmd with a click in the list do what they did

### Requirement: Every open merge request has a tab
The system SHALL give a merge request a tab when the user opens it, and SHALL never make a second tab for the same merge request of the same account.

#### Scenario: Open from the list, from Search anything and by a link
- **WHEN** the user opens a merge request in one of these ways
- **THEN** it has a tab in the band with its title, and that tab is the current one
- **AND** the tooltip has the project and the number too

#### Scenario: Open a merge request that has a tab
- **WHEN** the user opens a merge request again, in any way
- **THEN** cairn goes to its tab, and there is no second one

#### Scenario: Open a tab and stay in the list
- **WHEN** the user holds Cmd and clicks a merge request in the list, or clicks it with the middle button
- **THEN** it has a tab, and the list stays on the screen

#### Scenario: Places keep their place
- **WHEN** the user goes from the list to Settings and to a merge request
- **THEN** "Merge requests" and "Settings" stand at the same place in the band

#### Scenario: Title with odd text
- **WHEN** a title has HTML, is very long or has characters that turn the direction of text
- **THEN** the tab shows it as plain text, and the other tabs stay as they are

### Requirement: Going from tab to tab
The system SHALL let the user go to another tab with a click, and with Ctrl+Tab and Ctrl+Shift+Tab.

#### Scenario: Next and previous tab
- **WHEN** the user presses Ctrl+Tab or Ctrl+Shift+Tab
- **THEN** the next or the previous tab opens, and after the last one comes the first
- **AND** from the list, Ctrl+Tab opens the first tab and Ctrl+Shift+Tab the last one

#### Scenario: Fast switching
- **WHEN** the user asks for another tab before the one before it is there
- **THEN** only the last one that the user asked for opens

#### Scenario: Slow tab
- **WHEN** a tab was never opened and GitLab is slow
- **THEN** the page on the screen stays and can be used, and the tab says "Opening"
- **AND** when the user goes somewhere else in the meantime, the tab does not open by itself

#### Scenario: Tab that cannot open
- **WHEN** a tab was never opened and GitLab does not answer, or GitLab does not give the merge request
- **THEN** the screen says why, and Back goes to where the user was
- **AND** the tab stays

### Requirement: Nothing is lost by a switch
The system SHALL keep text that is not sent, and the place where the user reads, when the user goes to another tab, and when the user closes a tab and opens the merge request again.

#### Scenario: Text that is not sent
- **WHEN** the user types a comment, an answer or a summary, and goes to another tab at once
- **THEN** every word is there when the user comes back

#### Scenario: Text after closing a tab
- **WHEN** the user closes the tab with such text, and opens the merge request again
- **THEN** every word is there

#### Scenario: Same line
- **WHEN** the user reads in the middle of a file, goes to another tab and comes back
- **THEN** the same file is open at the same line

### Requirement: Closing a tab
The system SHALL close a tab with its cross, with the middle button, and with Cmd+W for the tab on the screen.

#### Scenario: Close the current tab
- **WHEN** the user closes the tab on the screen
- **THEN** the tab after it opens, or the one before it when it was the last of the row
- **AND** when that one is slow, the closed merge request is on the screen only until then, and not any more after the user goes somewhere else

#### Scenario: Close the last tab
- **WHEN** the user closes the only tab
- **THEN** the list is on the screen

#### Scenario: Close another tab
- **WHEN** the user closes a tab that is not on the screen, also one that still says "Opening"
- **THEN** the page on the screen does not change, and a late answer does not open the closed tab

#### Scenario: Cmd+W without a tab on the screen
- **WHEN** the list or Settings is on the screen and the user presses Cmd+W
- **THEN** the key does what it does without tabs

#### Scenario: Focus after closing
- **WHEN** the user closes a tab with a button in the band
- **THEN** the focus is on the tab that took its place, or on "Merge requests" when there is no tab left and no field asks for it

### Requirement: More tabs than fit
The system SHALL put the tabs that do not fit under a button that says how many there are, and SHALL always show the current tab.

#### Scenario: The menu
- **WHEN** the user opens "2 more"
- **THEN** it has the title, the project and the number of every hidden tab, and how many files are left when cairn knows that
- **AND** a click opens that merge request, and its tab is in the band

#### Scenario: Narrow and wide windows
- **WHEN** the window is 600 px wide or wider
- **THEN** nothing in the band is cut off but titles, and every button is at least 24 px wide and high

#### Scenario: Keyboard and screen reader
- **WHEN** the user goes through the band with the keyboard
- **THEN** every tab, its cross and the menu have a name, the current tab is marked as current, and a switch is said out loud

### Requirement: Open tabs in Search anything
The system SHALL offer every open tab in Search anything, as a group of its own, without asking GitLab. While the switch is off, Search anything SHALL have no such group.

#### Scenario: Open tabs with an empty field
- **WHEN** the user opens Search anything and types nothing
- **THEN** the first group is "Open tabs", in the order of the band, with the title, the project and the number of each
- **AND** the tabs under "2 more" are there too

#### Scenario: Type a word of a tab
- **WHEN** the user types a part of the title or the project, or "!12" or "12", and presses Enter on the tab
- **THEN** that tab opens

#### Scenario: Once in the results
- **WHEN** a merge request with a tab was also opened not long ago, or the user pastes its link
- **THEN** it stands only under "Open tabs"

#### Scenario: Turn tabs on or off from Search anything
- **WHEN** the user types "tabs" and chooses "Tabs for merge requests: On" or "Tabs for merge requests: Off"
- **THEN** it does what the switch in Settings does

### Requirement: Tabs after a restart
The system SHALL bring the tabs back after a restart as names only.

#### Scenario: Restart
- **WHEN** the user starts cairn again
- **THEN** the same tabs are there in the same order, and the list is on the screen
- **AND** cairn asks GitLab nothing for a tab until the user opens it

### Requirement: Tabs belong to an account
The system SHALL open a tab as the account that it was opened with.

#### Scenario: Two accounts
- **WHEN** the user has tabs of two accounts
- **THEN** each tab opens as its own account, whatever the account of the list is
- **AND** the name of the account stands at the right end of the band

#### Scenario: Sign out or remove an account
- **WHEN** the user signs out of an account, or removes it
- **THEN** its tabs are gone, and the tabs of other accounts stay
- **AND** after removing, no title of them is left on this computer

### Requirement: Turning the switch off
The system SHALL close all tabs when the user turns the switch off, and SHALL keep the texts and the open merge request.

#### Scenario: Off with tabs open
- **WHEN** the user turns the switch off while a merge request with text that is not sent is open behind Settings
- **THEN** the tabs are gone, also after a restart
- **AND** the merge request is still open behind Settings with its text

#### Scenario: On with a merge request open
- **WHEN** the user turns the switch on while a merge request is open behind Settings
- **THEN** that merge request has a tab
