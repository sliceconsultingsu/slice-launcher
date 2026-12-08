# The detector

Slice OS is connected to a detector of its own: a service that reads a text and says how likely it is to be AI-written. A member app that is on Slice OS's list can ask it from its server code. Nothing else of a member app can reach outside its own database ([member apps](member-apps.md#server-code-and-a-database)), and this does not change that: the app never calls the service. It asks Slice OS, and Slice OS decides whether to pass the text on.

The detector is the classifier from [Proofmark](https://github.com/ichen27/proofmark), an evaluation of AI-text detectors, running in a container on Slice's Cloudflare account as the Worker `slice-detector`. That Worker has no address of its own. Its code, its measurements and how it is deployed are in that repository under [`deploy/cloudflare/`](https://github.com/ichen27/proofmark/tree/main/deploy/cloudflare).

**Status (December 7, 2026):** the service is deployed, Slice OS is released with this path, and the outbound Worker is deployed with it. One app is listed, `ai-text-check` (AI Text Check), run by the maintainer. It is live and private, and shared with nobody yet. Its page and its two tools have had real texts scored through this path, with the same percentages as the classifier gives when it is run on its own.

## What has to be true before a text is passed on

All three, every time:

1. **The app is on the list.** The setting `DETECTOR_APPS` in [`platform/wrangler.jsonc`](../platform/wrangler.jsonc) names the apps, by ID. An app that is not listed is refused, and so is every app while the list is empty. Changing the list is a change to this repository, reviewed and released like any other. The list goes by ID alone, and an ID belongs to whoever makes an app with it first, so **list only an app that already exists and is run by the people who should have this**. An ID stays taken after its app is deleted, so it cannot pass to someone else later.
2. **The person whose request the code is answering may open the app** and is an active member. Slice OS names the app and the member itself; the app's code cannot. A request from one of the app's [pages open to people outside Slice](member-apps.md#pages-open-to-people-outside-slice) names no member, so it is refused: nobody outside Slice can have a text checked.
3. **Slice OS is connected to the detector**, through the `DETECTOR` binding in the same file.

The outside model is allowed app by app by a Slice admin, on the app's page. The detector is not, yet: one app uses it, and a list in the settings was the smaller change. If more apps need it, the same switch can be added.

## Where the text goes

From the app's code to Slice OS, and from Slice OS to the container, all on Slice's Cloudflare account. It is not sent to any AI company or to any other service. The container has no Internet access. Nothing along the way saves the text or writes any of it to a log: the service has no database and writes no file, and a failure is logged by its kind only.

A request that asks for marks gets the scored text back in the answer, sentence by sentence, so the app's page can show it. What the app then does with a member's text is the app's own business; its server code can keep it in the app's database if it was written to.

## Asking

An app's server code sends a `POST` to `https://slice.internal/detector`. That is no real site: the outbound Worker ([`platform/outbound/index.js`](../platform/outbound/index.js)) passes it to Slice OS's private entry.

```js
const answer = await fetch("https://slice.internal/detector", {
  method: "POST",
  body: JSON.stringify({ text: "The text to check.", marks: false, passagesAtMost: 12 }),
});
const result = await answer.json();
```

- `text`: up to 200,000 characters. Only the first 6,000 words or so are scored: twelve passages of up to 500 words.
- `marks` (optional, false unless given): also say which sentences read as AI-written. This costs several times the score, so ask for the score first and the marks second when a person is waiting.
- `passagesAtMost` (optional, 1 to 12): score only that many passages from the start of the text. Use it to keep an answer inside a time limit.
- Nothing else is accepted.

The answer has status 200 and the detector's result, or another status and `{ "error": "a sentence" }`:

| Status | Meaning                                                                                                 |
| ------ | ------------------------------------------------------------------------------------------------------- |
| 200    | The result. For a text under 63 words it is `{ "ok": false, "error": "..." }`: too short to judge.      |
| 400    | The request is not a text with those options, or the text is too long.                                  |
| 403    | The app is not on the list, or the person using it may not open the app.                                |
| 429    | The app is asking too often (30 texts a minute for one app).                                            |
| 502    | The detector could not be reached or could not answer. Its own error text is never passed on.           |
| 503    | With `"starting": true`: the detector is waking up; ask again in a few seconds. Without: not connected. |

### The result

```json
{
  "ok": true,
  "summary": {
    "ai_likelihood_percent": 93,
    "passages": 1,
    "bands": { "none": 0, "weak": 0, "moderate": 0, "strong": 1 },
    "label": "...",
    "reading": "..."
  },
  "passages": [
    {
      "index": 1,
      "words": 500,
      "scored_at_words": 500,
      "start": "The first 90 characters of the passage",
      "detectors": {
        "classifier-mirrors": { "ai_likelihood_percent": 93, "band": "strong", "score": 6.2 }
      },
      "marks": []
    }
  ],
  "notes": [],
  "private_reference": false,
  "limits": ["This is a score with error rates, not proof. ..."],
  "covered_words": 500,
  "scored_words": 500,
  "seconds": 1.1
}
```

This is an outline with made-up figures; a detector's entry carries more than is shown. The full result, with what each part means and how the percentage was measured, is described in [Proofmark's README](https://github.com/ichen27/proofmark#readme) and in [the service's own page](https://github.com/ichen27/proofmark/tree/main/deploy/cloudflare). Asked for marks, each passage also carries `sentences` (every scored sentence with a strength of 0, 1 or 2), `unscored` (the words of the passage that were not scored) and `marks_checked`.

Two things an app must not get wrong:

- **The percentage is a likelihood, not proof.** It is one classifier's reading, measured on held-out texts. It does not show who wrote something, and a page or a tool that reports it must say so.
- **A mark is about a stretch of text, not one sentence.** A sentence is marked when the 75 words or so around it read as AI-written. A human text the classifier gets wrong is marked like any other, so marks are not a second opinion on the score.

## How long it takes

Measured on the deployed service on December 7, 2026, without the hops through Slice OS:

| Text        | Score only | Score and marks |
| ----------- | ---------- | --------------- |
| 75 words    | 0.2 s      | 0.5 s           |
| 500 words   | 1.1 s      | 6.4 s           |
| 3,000 words | 9.2 s      | 30 s            |

Measured the whole way, from AI Text Check through Slice OS, on the same day. Each figure is from one to three runs, so read them as rough:

| What was asked                               | Time, as the app saw it       |
| -------------------------------------------- | ----------------------------- |
| A page's score for a 297-word text           | 1.1 s                         |
| The marks for it, asked next                 | about 4.3 s more              |
| A page's score for a 1,188-word text         | 4.2 s                         |
| The marks for it, asked next                 | about 17 s more               |
| A tool's score and marks for a 482-word text | 7.0 to 7.7 s                  |
| The same, as the first call after waking     | 8.3 s, and once more than 8.5 |
| A page's score when the container was asleep | 11.9 s, after two 503s        |

Set beside the table above, the two hops look to add about a second to a 500-word check with marks. Server code that waited 7 seconds in a tool and 17 seconds for a page was answered: waiting on the detector fits inside what a member app's code is allowed.

The container sleeps when nobody has used it for a while: 12 and 15 minutes after the last request, in two measurements. The next request wakes it, which took about 12 seconds (25 seconds right after a deploy), and is answered at once with 503 and `"starting": true` in the meantime. Slice OS waits up to 60 seconds for one answer.

A [tool for a member's AI](member-apps.md#tools-for-a-members-ai) has 10 seconds in all. That is enough for about 2,000 words without marks. One 500-word passage with marks fits only just: it takes 7 to 8 seconds through Slice OS, and longer in the first call after the container wakes. A tool should give the detector less than its 10 seconds, and say plainly when the detector is asleep or was too slow, so that the AI asks again.

## What it costs

The container is billed while it is awake: about 4 US cents for an hour awake and idle at the prices of December 2026, nothing asleep. One check on its own costs just under a cent, nearly all of it the minutes the container then stays awake. An app that asked on a schedule would keep it awake all month, at about 28 dollars; do not build one.

## Switching it on

Done by the maintainer, in this order:

1. Deploy `slice-detector`, as its own page describes. Done on December 7, 2026. **Slice OS cannot be released with the `DETECTOR` binding until that Worker exists on the account.**
2. Release Slice OS with this code. Done on December 7, 2026.
3. Deploy the outbound Worker: `pnpm --filter @slice/launcher exec wrangler deploy --config outbound/wrangler.jsonc`. Until then an app's call to `/detector` is refused like any other. Done on December 7, 2026. A release of Slice OS does not deploy this Worker, so a later change to [`platform/outbound/`](../platform/outbound/) needs this step again.
4. Make the app, then list its ID in `DETECTOR_APPS` and release. The app `ai-text-check` was made on December 7, 2026 and is run by the maintainer, so it was listed in the release of step 2. **List an ID only after the app exists and you have checked who runs it**: an ID belongs to whoever makes an app with it first, so an ID listed before its app existed would hand the detector to any member who made that app.

To switch it off for one app, take it off the list and release. To switch it off for everyone, empty the list.

## What has not been verified

Texts have travelled the whole way from an app to the container and back, from a page and from a tool. Still open:

- Each refusal is tested with stand-ins for the service and for Slice OS. Live, only one was seen: a sleeping detector answers 503 with `"starting": true`. An app that is not listed, a member who may not open the app, a page open to people outside Slice, and the limit of 30 texts a minute were not tried live.
- One app, used by one person, has asked. Several people asking at once has not been tried.
- The times through Slice OS are from a few runs on one day.
- A text near the longest allowed has not been sent through Slice OS.
- What an app could already reach through the outbound Worker (Slice's history, the outside model) was not tried again after that Worker was deployed with the `/detector` path.
