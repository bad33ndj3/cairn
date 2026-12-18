/** An invented OpenSpec change on a spec that exists, with all four kinds of change. */
import type { Files } from './fake-gitlab'

export const change = 'openspec/changes/longer-pickup'
export const current = 'openspec/specs/pickup-points/spec.md'
export const delta = `${change}/specs/pickup-points/spec.md`
export const archived = 'openspec/changes/archive/2026-02-03-opening-hours/specs/opening-hours/spec.md'

export const currentSpec = `# Pickup points

## Purpose

Where a customer can pick up a parcel, and for how long.

## Requirements

### Requirement: Time to pick up
The system SHALL keep a parcel at the pickup point for 7 days.
After that, the parcel goes back to the sender.

#### Scenario: The customer is late
- **WHEN** the parcel waits for 7 days
- **THEN** the system sends it back to the sender

#### Scenario: The customer asks for more time
- **WHEN** the customer calls the shop
- **THEN** the shop writes the new date on the parcel

### Requirement: Message on arrival
The system SHALL send a message when the parcel arrives at the pickup point.

#### Scenario: The parcel arrives
- **WHEN** the shop scans the parcel
- **THEN** the customer gets a message with the address of the shop

### Requirement: Paper list
The system SHALL print a list of all parcels for the shop every morning.

#### Scenario: The printer is empty
- **WHEN** the printer has no paper
- **THEN** the shop calls the help desk

### Requirement: Show an ID
The system SHALL ask the shop to check the name on an ID.

#### Scenario: Another name
- **WHEN** the name on the ID is not the name on the parcel
- **THEN** the shop keeps the parcel
`

export const deltaSpec = `# Longer pickup

## MODIFIED Requirements

### Requirement: Time to pick up
The system SHALL keep a parcel at the pickup point for 14 days. After that,
the parcel goes back to the sender.

#### Scenario: The customer is late
- **WHEN** the parcel waits for 14 days
- **THEN** the system sends it back to the sender

### Requirement: Check the name
The system SHALL ask the shop to check the name on an ID or on a phone.

#### Scenario: Another name
- **WHEN** the name on the ID is not the name on the parcel
- **THEN** the shop keeps the parcel

### Requirement: Night locker
The system SHALL open the locker with a code of 6 numbers.

## ADDED Requirements

### Requirement: Reminder
The system SHALL send a second message 2 days before the parcel goes back.

#### Scenario: Already picked up
- **WHEN** the customer has the parcel
- **THEN** the system sends no second message

## REMOVED Requirements

### Requirement: Paper list
**Reason**: Every shop has a screen now.
**Migration**: The same list is on the screen of the shop.

## RENAMED Requirements

- FROM: \`### Requirement: Show an ID\`
- TO: \`### Requirement: Check the name\`
`

const hours = (until: string) => `# Opening hours

## Requirements

### Requirement: Hours of a shop
The system SHALL show when a shop is open, until ${until} days ahead.
`

const proposal = `# Keep parcels longer

## Why

One in nine parcels goes back while the customer is still on the way. The rules are in \`docs/RULES.md\`, and the spec of today is \`openspec/specs/pickup-points/spec.md\`.

## What changes

- A parcel waits 14 days, see \`specs/pickup-points/spec.md\`.
- The customer gets a reminder. The code is in \`src/pickup/reminder.ts:2\`.
- The words \`and/or\`, \`docs/nothing.md\` and \`14 days\` are not files.

## Numbers

${Array.from({ length: 24 }, (_, i) => `In week ${i + 1}, shop ${i + 3} sent ${i * 7 + 12} parcels back. Most customers came ${(i % 4) + 1} days later, and the shop had to say no.`).join('\n\n')}

## Links

The [rules of the shops](../../../docs/RULES.md#the-shop), the [folder with specs](../../specs), a [page that is gone](../gone.md) and [a website](https://docs.example.net/pickup).
`

const rules = `# Rules

This page is about the shops.

${Array.from({ length: 30 }, (_, i) => `Rule ${i + 1}: shop ${i + 1} keeps its parcels behind the counter.`).join('\n\n')}

## The shop

A shop checks every parcel, see \`docs/HELP.md\`.
`

export const specChange: Files = {
  [`${change}/proposal.md`]: { new: proposal },
  [delta]: { new: deltaSpec },
  [`${change}/specs/night-lockers/spec.md`]: { new: '## ADDED Requirements\n\n### Requirement: Light\nThe system SHALL turn on the light at night.\n\n## REMOVED Requirements\n\n### Requirement: Old key\n**Reason**: There is a code now.\n' },
  [archived]: { old: '## MODIFIED Requirements\n\n### Requirement: Hours of a shop\nThe system SHALL show when a shop is open, until 30 days ahead.\n\n## REMOVED Requirements\n\n### Requirement: Sunday\n', new: '## MODIFIED Requirements\n\n### Requirement: Hours of a shop\nThe system SHALL show when a shop is open, until 30 days ahead.\n\n## REMOVED Requirements\n\n### Requirement: Sunday\n', from: 'openspec/changes/opening-hours/specs/opening-hours/spec.md' },
  'openspec/specs/returns/spec.md': { old: '# Returns\n\n## Requirements\n\n### Requirement: Label\nThe label is free for 10 days.\n', new: '# Returns\n\n## Requirements\n\n### Requirement: Label\nThe label is free for 20 days.\n' },
}

export const repository: Record<string, string> = {
  [current]: currentSpec,
  'openspec/specs/opening-hours/spec.md': `${hours('14')}\n### Requirement: Sunday\nThe system SHALL hide shops that are closed on Sunday.\n`,
  'docs/RULES.md': rules,
  'docs/HELP.md': '# Help\n\nCall the help desk.\n',
  'docs/film.mp4': 'a\0b',
  'src/pickup/reminder.ts': '/** Days before the parcel goes back. */\nexport const reminder = 2\n',
}
