# n8n-nodes-enviala

This is an n8n community node package. It lets you use [envíala](https://www.enviala.co) in your n8n workflows.

envíala is a Colombian logistics platform for cash-on-delivery (COD) e-commerce: one account to quote, create and track shipments with several carriers (Coordinadora, Envía, Envíala Express same-day in Bogotá and more), collect the money on delivery and resolve delivery issues.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/sustainable-use-license/) workflow automation platform.

- [Installation](#installation)
- [Operations](#operations)
- [Trigger events](#trigger-events)
- [Credentials](#credentials)
- [Compatibility](#compatibility)
- [Usage](#usage)
- [Resources](#resources)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation and install `n8n-nodes-enviala`.

## Operations

**Shipment**
- **Create**: create a shipment and generate its tracking number (guía), with or without cash on delivery. Set an *Order Number* to prevent duplicate shipments when a workflow is retried.
- **Get**: get a shipment by its envíala ID.
- **Get Many**: list shipments, filtered by order number, tracking number, status, recipient or date.
- **Cancel**: cancel a shipment and void its tracking number before the carrier picks it up.
- **Get Label**: download the shipping label as a PDF (10×15 cm thermal or letter size).
- **Get Tracking Events**: get the tracking history of a shipment.

**Quote**
- **Calculate**: all-inclusive price and delivery time of each available carrier for a destination, without creating anything.

**Delivery Issue** (novedad)
- **Get Many**: open or resolved delivery issues, for the whole account or one shipment.
- **Resolve**: reschedule, retry or return to sender.

**Manifest**
- **Create**: create the pickup manifests of shipments waiting for pickup, grouped by carrier.

**Wallet**
- **Get Balance**: current balance of your envíala wallet (read-only).

## Trigger events

The **envíala Trigger** node registers a webhook in your envíala account when the workflow is activated and removes it when it is deactivated. Every delivery is verified with its HMAC-SHA256 signature.

| Event | When |
|---|---|
| Shipment Created | a tracking number was generated |
| Shipment Picked Up | the carrier picked up the package |
| Shipment in Transit | in transit or out for delivery |
| Shipment Delivered | delivered |
| Shipment Returned | returned to the sender |
| Delivery Issue | a delivery issue was opened (wrong address, recipient absent, rejected…) |
| Delivery Rescheduled | a delivery issue was resolved by rescheduling |
| COD Settled | the cash collected on delivery was settled to your wallet |
| Advance Approved / Advance Settled | balance advance approved / recovered |

With **Include Shipment Details** on (default), the trigger also adds the full shipment (recipient, address, amounts) under `shipment`.

envíala only delivers events to public HTTPS URLs, so your n8n instance must be reachable from the internet (n8n Cloud works out of the box).

## Credentials

1. In envíala, go to **Settings → Developers** and create an API key.
   - `env_live_…` keys create real shipments.
   - `env_test_…` keys use the sandbox: simulated carrier, no wallet charges. Test shipments can be moved through their statuses with the API to fire trigger events.
2. Give the key the scopes your workflow needs: `shipments:read`, `shipments:write`, `tracking:read`, `novelties:read`, `novelties:write`, `manifests:write`, `wallet:read` and `webhooks:manage` (needed by the trigger).
3. In n8n, create an **Envíala API** credential and paste the key.

## Compatibility

Requires n8n 1.0 or later (n8n nodes API version 1). Developed against `n8n-workflow` 3.x.

## Usage

**New order → shipment**: a trigger for your orders (Google Sheets, a form, your store…) → **envíala › Quote › Calculate** → **envíala › Shipment › Create** using `{{ $json.cheapestCarrier }}` as the carrier and the order number as *Order Number* → send the tracking URL (`trackingUrl`) to your customer.

**Delivery issue → your team**: **envíala Trigger** on *Delivery Issue* → notify your team (Slack, Telegram, email) → when the customer answers, **envíala › Delivery Issue › Resolve** with the `noveltyId` from the event.

**Delivered → your CRM**: **envíala Trigger** on *Shipment Delivered* → update the order in your system using `externalId` (your order number).

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [envíala API documentation](https://www.enviala.co/docs)
- [envíala](https://www.enviala.co)

## License

[MIT](LICENSE.md)
