# n8n-nodes-aceituno

An n8n trigger for [Aceituno](https://aceituno.io), a webhook gateway. Your provider sends webhooks
to Aceituno, which stores them and delivers them to your workflow. If n8n is down or restarting,
the delivery is retried.

A delivery counts as done once n8n has received it. **A workflow that fails after that is not
retried**: retry the execution in n8n, or replay the event in Aceituno.

## What happens when n8n is down

Each event is tried once and then retried after 1 minute, 5 minutes, 30 minutes, 2 hours, 6 hours
and 12 hours, about 20 hours in total. After that it is marked as failed, and you can replay it while
it is still in your history (7 days on the free plan).

## Install

On self-hosted n8n, open **Settings > Community nodes**, choose **Install** and enter
`n8n-nodes-aceituno`. n8n Cloud does not allow community nodes it has not verified.

## Set up

1. Create an account on [aceituno.io](https://aceituno.io) and add a source.
2. Create an API key on the account page.
3. In n8n, add the **Aceituno Trigger** node, create a credential with that key and pick the source.
4. Give your provider the ingest URL of the source: `https://api.aceituno.io/ingest/<source id>`.
5. Activate the workflow.

The node adds your webhook URL as a destination of the source and checks the signature of every
delivery.

## Requirements

n8n needs a public HTTPS address, because Aceituno delivers to it. If n8n is behind a proxy, set
`WEBHOOK_URL` to that address.

## Good to know

- Turning a workflow off keeps the destination, so events that arrive meanwhile are retried. To stop
  receiving, delete the destination in Aceituno.
- The free plan allows one destination per source. While you test a workflow that uses such a source,
  **events go to the test URL instead of production**. The node moves the destination back when the
  test ends. To keep a live workflow untouched, test a copy of it on a second source.
- Use one source per workflow.
- A new destination receives at most 10 events a second. You can raise that in Aceituno.

## Cost

The free plan includes 10,000 events a month, with no card needed. See
[plans](https://aceituno.io/docs/plans).

## Questions and feedback

Write to [hello@aceituno.io](mailto:hello@aceituno.io) or open an
[issue on GitHub](https://github.com/AceitunoIO/n8n-nodes-aceituno/issues).

## License

MIT
