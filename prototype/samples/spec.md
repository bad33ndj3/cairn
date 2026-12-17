# Keep a quote for ten minutes

This invented document is the sample for the prototype. It describes a small parcel service that does not exist.

## How a booking runs

```mermaid
flowchart TD
  A[Sender asks for a price] --> B{Is there a fresh quote?}
  B -->|yes| C[Use the quote]
  B -->|no| D[Ask all couriers]
  D --> E[Keep the cheapest rate]
  E --> C
  C --> F[Write to the ledger]
  F -->|same key| G[Give the first answer again]
  F -->|new key| H[Book the parcel]
```

## Price

A parcel gets one price, and that price does not change while the sender is still looking at it. The sender sees how long the price stays valid, and gets a clear message when the time is over. When the ledger does not answer, the sender keeps the form and can try again without typing everything a second time. A second attempt uses the same key, so the parcel is never booked twice, even when the first answer arrives late.

- The price rule is checked before the booking starts.
- A failed price check is shown next to the field.

> When the ledger does not answer, the sender keeps the form and can try again without typing everything a second time.

## Time

The sender sees how long the price stays valid, and gets a clear message when the time is over. When the ledger does not answer, the sender keeps the form and can try again without typing everything a second time. A second attempt uses the same key, so the parcel is never booked twice, even when the first answer arrives late. The courier only sees parcels that are paid, because an unpaid parcel takes a place in the van that somebody else could use.

- The time rule is checked before the booking starts.
- A failed time check is shown next to the field.

| Step | Minutes |
| --- | --- |
| Quote | 10 |
| Payment | 5 |

> A second attempt uses the same key, so the parcel is never booked twice, even when the first answer arrives late.

## Connection

When the ledger does not answer, the sender keeps the form and can try again without typing everything a second time. A second attempt uses the same key, so the parcel is never booked twice, even when the first answer arrives late. The courier only sees parcels that are paid, because an unpaid parcel takes a place in the van that somebody else could use. A parcel gets one price, and that price does not change while the sender is still looking at it.

- The connection rule is checked before the booking starts.
- A failed connection check is shown next to the field.

> The courier only sees parcels that are paid, because an unpaid parcel takes a place in the van that somebody else could use.

## Retry

A second attempt uses the same key, so the parcel is never booked twice, even when the first answer arrives late. The courier only sees parcels that are paid, because an unpaid parcel takes a place in the van that somebody else could use. A parcel gets one price, and that price does not change while the sender is still looking at it. The sender sees how long the price stays valid, and gets a clear message when the time is over.

- The retry rule is checked before the booking starts.
- A failed retry check is shown next to the field.

```ts
const key = `${parcel.id}:${route.id}`
await ledger.write(parcel.id, price, { key })
```

See `src/quote-service.ts` for the code of this rule.

> A parcel gets one price, and that price does not change while the sender is still looking at it.

## Courier

The courier only sees parcels that are paid, because an unpaid parcel takes a place in the van that somebody else could use. A parcel gets one price, and that price does not change while the sender is still looking at it. The sender sees how long the price stays valid, and gets a clear message when the time is over. When the ledger does not answer, the sender keeps the form and can try again without typing everything a second time.

- The courier rule is checked before the booking starts.
- A failed courier check is shown next to the field.

> The sender sees how long the price stays valid, and gets a clear message when the time is over.

## Refund

A parcel gets one price, and that price does not change while the sender is still looking at it. The sender sees how long the price stays valid, and gets a clear message when the time is over. When the ledger does not answer, the sender keeps the form and can try again without typing everything a second time. A second attempt uses the same key, so the parcel is never booked twice, even when the first answer arrives late.

- The refund rule is checked before the booking starts.
- A failed refund check is shown next to the field.

> When the ledger does not answer, the sender keeps the form and can try again without typing everything a second time.

## Report

The sender sees how long the price stays valid, and gets a clear message when the time is over. When the ledger does not answer, the sender keeps the form and can try again without typing everything a second time. A second attempt uses the same key, so the parcel is never booked twice, even when the first answer arrives late. The courier only sees parcels that are paid, because an unpaid parcel takes a place in the van that somebody else could use.

- The report rule is checked before the booking starts.
- A failed report check is shown next to the field.

> A second attempt uses the same key, so the parcel is never booked twice, even when the first answer arrives late.

## Storage

When the ledger does not answer, the sender keeps the form and can try again without typing everything a second time. A second attempt uses the same key, so the parcel is never booked twice, even when the first answer arrives late. The courier only sees parcels that are paid, because an unpaid parcel takes a place in the van that somebody else could use. A parcel gets one price, and that price does not change while the sender is still looking at it.

- The storage rule is checked before the booking starts.
- A failed storage check is shown next to the field.

> The courier only sees parcels that are paid, because an unpaid parcel takes a place in the van that somebody else could use.

## Limits

A second attempt uses the same key, so the parcel is never booked twice, even when the first answer arrives late. The courier only sees parcels that are paid, because an unpaid parcel takes a place in the van that somebody else could use. A parcel gets one price, and that price does not change while the sender is still looking at it. The sender sees how long the price stays valid, and gets a clear message when the time is over.

- The limits rule is checked before the booking starts.
- A failed limits check is shown next to the field.

> A parcel gets one price, and that price does not change while the sender is still looking at it.

## Unsafe

<script>window.hacked = true</script>

<!-- this comment stays hidden -->

The end of the sample.
