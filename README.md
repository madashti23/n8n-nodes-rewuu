# n8n-nodes-rewuu

This is an n8n community node for **Rewuu Feedback Forms**.

Rewuu is a company that builds AI that asks follow-up questions. Its first product, Rewuu Feedback Forms, is AI customer feedback software: a business shares a form, a customer has a short conversation with it, and the business reads what the customer said in its Inbox.

These nodes use [Rewuu's public REST API](https://rewuu.com/docs/api) and nothing else. They let a workflow make and read feedback forms, read the conversations a form brought in, and start when Rewuu sends an event.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/n8n-community-license/) workflow automation platform.

[Installation](#installation)
[Operations](#operations)
[Credentials](#credentials)
[Compatibility](#compatibility)
[Usage](#usage)
[Resources](#resources)
[Version history](#version-history)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation.

The package is `n8n-nodes-rewuu`. After installing it, the **Rewuu** and **Rewuu Trigger** nodes are available in the node panel.

## Operations

### Rewuu

| Resource | Operation | What it does |
| --- | --- | --- |
| Account | Get Current Business | Reads the business the API key belongs to, and what the key may do |
| Form | Create | Makes and publishes a feedback form in one step, and returns the link to share |
| Form | Get | Reads one form, with its settings and its current status |
| Form | Get Many | Reads the business's forms, newest first, a page at a time |
| Form | Get Options | Reads the first-question languages, tones, name formats and rule sets a form can use |
| Conversation | Get | Reads one conversation: the form, the questions as the customer saw them, the answers, the customer's details if they chose to leave them, and the link in Rewuu |
| Conversation | Get Many | Reads the conversations that reached the business, newest first, with an optional form filter and start time |
| Withdrawal | Get Many | Reads the conversations customers withdrew, by ID and time only, so a workflow can remove what it kept of them |

Every operation is scoped to the business the API key belongs to. No field names a business, a user or a role.

### Rewuu Trigger

Starts a workflow when Rewuu sends an event:

- **Conversation Finished** - a conversation reached the business: it was finished, or it was left unfinished and given to the business two hours later.
- **Conversation Updated** - a customer edited an answer after the end; the event carries the conversation as it is now.
- **Conversation Withdrawn** - a customer withdrew a conversation. The event carries its ID, product, form and time, never what the customer wrote.
- **Rule Carried Out** - one of the business's own rules was carried out in a conversation that reached the business.

The trigger can be limited to one form, or left open to every form. When it is turned on, it adds a webhook endpoint in Rewuu for the workflow's address; when it is turned off, it removes it.

Each event is checked against the endpoint's signing secret before it starts a workflow. An event with a missing, wrong, or stale signature is refused, and the workflow is not run. See [Webhook signatures](#webhook-signatures).

## Credentials

You need an API key from Rewuu. A business owner makes one under **Settings -> Integrations -> API keys** ([open Rewuu](https://rewuu.com/dashboard/settings?section=integrations)). The key is shown once, so keep it when you make it.

- **Read-only** keys (the default) can read forms and conversations: everything except Create, and the trigger.
- **Full access** keys add making forms and managing webhooks. The trigger needs one, because it adds and removes its own endpoint.

In n8n, make a **Rewuu API** credential and paste the key. The key starts with `rwu_`. The credential is checked with `GET /me`, which names the business, and the connection is labelled with that name.

The **Base URL** field is set to `https://rewuu.com/api/rest/v1` and should be left as it is unless Rewuu tells you otherwise.

Each key belongs to one business, and up to ten keys can be active at once. Revoking a key in Rewuu stops it at once.

## Compatibility

- Requires n8n 1.0 or later, and Node.js 20 or later.
- Works on n8n Cloud and on a self-hosted n8n.
- The trigger needs an address Rewuu can reach: a public HTTPS address on port 443, with no redirect. n8n Cloud provides one. On a self-hosted instance, set `WEBHOOK_URL` to the instance's public address before turning the trigger on.
- Rewuu sends at most ten webhook endpoints per business, and the trigger uses one per workflow.

## Usage

A few things worth knowing:

- **Making a form.** Create needs a name (up to 60 characters) and a purpose: what you want to learn from customers, up to 200 characters. Everything else is optional and has a default in Rewuu. The response carries the link to share, which works as soon as it is returned.
- **Request ID.** Create takes an optional UUID as a request ID. Sending the same ID again returns the form it made instead of making another, which is useful when an earlier run's reply was lost. Leave it empty to make a new form each time.
- **Reading many.** Get Many operations read a page at a time from Rewuu and can either return everything or stop at a limit. Conversations and withdrawals can be filtered by form; conversations can also be filtered by the time they reached the business.
- **Withdrawals.** A withdrawal carries no content, only the conversation's ID and the time. Use it to remove what your workflow kept of that conversation.
- **Refusals.** Rewuu answers a refusal with a code and a message, and the node shows that message as it is. A read-only key used for Create or for the trigger fails with a message saying the key cannot do that.

### Webhook signatures

Rewuu signs every event as the [Standard Webhooks](https://www.standardwebhooks.com) specification describes:

- `webhook-id`, `webhook-timestamp` and `webhook-signature` headers;
- an HMAC-SHA256 of `id.timestamp.body`, base64 encoded, sent as `v1,<signature>`;
- a secret that starts with `whsec_`, whose remaining characters are the base64 encoding of the key.

The trigger checks that signature with the secret Rewuu returned when the endpoint was made, in constant time, and refuses an event whose timestamp is further from the instance's clock than the tolerance (five minutes by default). A refused event does not run the workflow.

If the secret is ever rotated in Rewuu, or the endpoint is changed, turn the trigger off and on again: it removes the old endpoint and makes a new one, and keeps the new secret. Turning **Verify Signature** off is meant for testing only.

## Resources

- [Rewuu documentation](https://rewuu.com/docs)
- [Rewuu API documentation](https://rewuu.com/docs/api)
- [n8n community nodes documentation](https://docs.n8n.io/integrations/community-nodes/)
- [Standard Webhooks](https://www.standardwebhooks.com)

## Version history

- **0.1.0** - First release: Account, Form, Conversation and Withdrawal operations, and the Rewuu Trigger with signature verification.
