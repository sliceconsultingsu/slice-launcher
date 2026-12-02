# The outside model

Slice OS can be connected to one outside model, so that a chosen member app's server code can ask it a question and get a structured answer back. Nothing else of a member app can reach outside Slice ([member apps](member-apps.md#server-code-and-a-database)), and this does not change that: the app never calls the provider. It asks Slice OS, and Slice OS decides whether to ask the provider.

## What has to be true before a question leaves Slice

All three, every time:

1. **A Slice admin has allowed that app.** On the app's page in Slice OS, under **Outside model**. Nobody else can, the people who run the app included, and no AI can. The choice is about the app, so it outlasts a new version, and it is recorded in the activity history with who made it.
2. **The person whose request the code is answering may open the app** and is an active member. Slice OS names the app and the member itself; the app's code cannot.
3. **Slice OS holds the provider's key.** It is a Worker secret of Slice OS, `OPENAI_API_KEY`, stored by the maintainer and never in Git. No app is ever shown it.

Why an admin decides: an app's code is written by the people who run it, and whatever that code sends goes to the provider. Allowing an app means trusting it to send only what the question needs.

## Asking

An app's server code sends a `POST` to `https://slice.internal/model`. That is no real site: the outbound Worker ([`platform/outbound/index.js`](../platform/outbound/index.js)) passes it to Slice OS's private entry.

```js
const answer = await fetch("https://slice.internal/model", {
  method: "POST",
  body: JSON.stringify({
    instructions: "What the model is asked to do.",
    input: "What it is asked about.",
    schema: { type: "object", properties: {}, required: [], additionalProperties: false },
  }),
});
const { output } = await answer.json(); // an object in the shape of `schema`
```

- `instructions`, up to 6,000 characters; `input`, up to 60,000; `schema`, a JSON schema for an object, up to 8,000 characters. Nothing else is accepted: an app cannot choose the model or any other setting.
- The answer is `{ "output": ... }` with status 200, or `{ "error": "a sentence" }`:

| Status | Meaning                                                                    |
| ------ | -------------------------------------------------------------------------- |
| 400    | The question is not instructions, input and a schema for an object.        |
| 403    | The app has not been allowed, or the person using it may not open the app. |
| 429    | The app is asking too often (120 questions a minute for one app).          |
| 502    | The model could not be reached or did not answer in the shape asked for.   |
| 503    | Slice OS is not connected to a model yet.                                  |

An app should work without the model: every status but 200 means "carry on without it".

## What Slice OS sends the provider

The question goes to OpenAI's Responses API with Slice OS's key, the model named by `APP_MODEL` in [`platform/wrangler.jsonc`](../platform/wrangler.jsonc), a limit on the length of the answer, and `store: false`, which asks the provider not to keep the exchange. The provider's own error text is never passed back to an app, because it can name the key or the account.

Slice OS does not look at what an app sends. Spending is limited by the per-app rate limit here and by the budget set on the provider's side, which the maintainer should set before storing a key.

## Switching it on

Done by the maintainer, in this order:

1. Release Slice OS with this code.
2. Deploy the outbound Worker: `pnpm --filter @slice/launcher exec wrangler deploy --config outbound/wrangler.jsonc`.
3. Create a key at the provider, with a spending limit, and store it: `pnpm --filter @slice/launcher exec wrangler secret put OPENAI_API_KEY`.
4. Allow an app on its page in Slice OS.

To switch it off for everyone, delete the secret. To switch it off for one app, take the allowance back on its page.

## What has not been verified

The code is tested with a stand-in for the provider. Until a real key is stored, no real question has been asked, and the provider's answer format has been checked against its documentation only.
