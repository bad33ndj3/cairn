/** An invented OpenSpec change about parcels, with everything a page can have. */
import type { Files } from './fake-gitlab'

export const folder = 'openspec/changes/retry-parcels'
export const pixel = 'base64:iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC'

const proposal = `---
title: Send failed parcels again
owner: team-delivery
---

# Send failed parcels again

## Why

A courier sometimes refuses a parcel because its own system is down. Today we drop the parcel after one attempt, and someone has to send it again by hand. Last month that happened 340 times.

## What changes

- A refused parcel is offered again, at most 8 times.
- The wait between two attempts grows, see the [design](design.md#waiting-time).
- A parcel that still fails goes to a list that people can read.

## Not in this change

1. Choosing another courier.
2. Telling the customer about the delay.
`

const specOld = `# Delivery

## Requirement: Attempt limit

The system SHALL offer a parcel to the courier at most 1 time.

### Scenario: The courier stays down

- **GIVEN** a courier that always answers with an error
- **WHEN** attempt 1 fails
- **THEN** the parcel is marked as failed

## Requirement: Fixed delay

The system SHALL wait 5 minutes before it offers the next parcel.

## Requirement: Label

The system SHALL print the label before the first attempt.

### Scenario: The printer is empty

- **WHEN** the printer has no paper
- **THEN** the parcel waits, and no attempt is counted
`

const specNew = `# Delivery

## Requirement: Attempt limit

The system SHALL offer a parcel to the courier at most 8 times.

### Scenario: The courier stays down

- **GIVEN** a courier that always answers with an error
- **WHEN** attempt 8 fails
- **THEN** the parcel is marked as failed and kept for 30 days

## Requirement: Growing delay

The system SHALL double the wait after every failed attempt, starting at 2 minutes.

### Scenario: The third attempt fails

- **WHEN** attempt 3 fails
- **THEN** the next attempt starts after at least 8 minutes

## Requirement: Label

The system SHALL print the label before the first attempt.

### Scenario: The printer is empty

- **WHEN** the printer has no paper
- **THEN** the parcel waits, and no attempt is counted
`

const design = `# Design

## Context

Every courier has its own queue. One worker reads all queues.

## How a parcel moves

\`\`\`mermaid
flowchart LR
  A[New parcel] --> B{Courier accepts?}
  B -- yes --> C[On its way]
  B -- no --> D[Wait]
  D --> B
  D -- 8 attempts --> E[Failed list]
\`\`\`

The wait stands in the database, so a restart does not lose it.

## Waiting time

| Attempt | Wait before it | Total |
| --- | ---: | ---: |
| 1 | 0 minutes | 0 minutes |
| 2 | 2 minutes | 2 minutes |
| 3 | 4 minutes | 6 minutes |
| 4 | 8 minutes | 14 minutes |

\`\`\`ts
// Attempt 1 starts at once.
export function waitBefore(attempt: number): number {
  if (attempt <= 1) return 0
  return 2 ** (attempt - 1) * 60_000
}
\`\`\`

> A courier can ask for more time with the \`Retry-After\` header.
> Then we use the longer of the two.

## Pictures

![The queue screen](../../../docs/queue.png)

![Outside](https://pictures.example.net/cat.png)

## Raw HTML

<script>document.title = 'hacked'</script>

<img src="https://pictures.example.net/spy.png" onerror="document.title = 'hacked'">

[A bad link](javascript:document.title='hacked') and a [good link](https://docs.example.net/retry).
`

const tasks = `# Tasks

- [x] 1.1 Store the number of attempts. Verify that a restart keeps it.
- [ ] 1.2 Calculate the wait. Verify with one test for each row of the table.
  - Round to whole seconds.
- [ ] 1.3 Show the failed list. Verify with 0, 1 and 200 parcels.
`

export const sample: Files = {
  [`${folder}/tasks.md`]: { new: tasks },
  [`${folder}/design.md`]: { new: design },
  [`${folder}/proposal.md`]: { new: proposal },
  [`${folder}/specs/delivery/spec.md`]: { old: specOld, new: specNew },
  'docs/by-hand.md': { old: '# By hand\n\nSearch the parcel and press Send.\n' },
  'docs/couriers.md': { old: '# Couriers\n\nNorth and South.\n', new: '# Couriers\n\nNorth and South.\n', from: 'docs/partners.md' },
  'docs/queue.png': { new: pixel },
  'src/retry.ts': { old: 'export const limit = 1\n', new: 'export const limit = 8\n' },
}

export const description = `Parcels that a courier refuses are sent again.

<!-- cairn:v1 -->
- \`docs/couriers.md\` this must not be shown
<!-- /cairn -->

**Please read the spec first.** The numbers come from last month.`

/** A file like a large spec, with a heading, a sentence, a list and code in turn. */
export function largeFile(bytes: number, change = '') {
  const parts = ['# Large file\n\n']
  for (let i = 1, size = 0; size < bytes; i++) {
    const part = `## Requirement ${i}\n\nThe system SHALL keep parcel ${i} for ${i % 30} days, and ${i === 2000 ? change : 'tell'} the sender when that changes.\n\n- **WHEN** parcel ${i} is lost\n- **THEN** the sender gets a message\n\n${i % 20 ? '' : `\`\`\`json\n{ "parcel": ${i} }\n\`\`\`\n\n`}`
    parts.push(part)
    size += part.length
  }
  return parts.join('')
}
