# Using local-search

Store text, then find it by meaning, and by exact names and words. Use it to let people ask questions about notes or documents, or to give a language model the right passages.

It uses [local-embed](embed.md) to understand meaning, and starts it for you.

## Install

In the [local-ai-kit](README.md#1-start-the-services) folder:

<!-- not run by the test -->
```bash
docker compose up -d local-search
```

Or [inside your app](README.md#4-put-it-inside-your-app), include the `search` folder. Its address there is `http://local-search:9878`.

It's ready when this says `"model_ready": true`:

```bash
curl http://localhost:9878/health
```

To try it without code, open [localhost:9878](http://localhost:9878).

**If you set [an API key](settings.md#api-key),** send it with every request but `/health`: add `-H 'Authorization: Bearer YOUR_KEY'` to `curl`, or an `authorization` header in code. The samples here leave it out.

## The idea

- A **document** is a piece of text with an `id` you choose. Sending the same `id` again replaces it.
- A **collection** is a separate set of documents, made when you first use it.
- **Labels** are details to filter by, such as an author or a date.

## Add text

```bash
curl -X PUT http://localhost:9878/collections/handbook/documents -H 'Content-Type: application/json' -d '{
  "wait": true,
  "documents": [
    { "id": "leave", "text": "Ask your manager for time off at least two weeks ahead.", "labels": { "topic": "people" } },
    { "id": "laptop", "text": "Report a lost laptop to IT straight away, on extension 4410.", "labels": { "topic": "it" } },
    { "id": "printer", "text": "The printer on floor 2 uses toner TN-2420.", "labels": { "topic": "it" } }
  ]
}'
```

`wait` answers once the text can be searched, or after 30 seconds. For a lot of text, leave it out: local-search saves the text at once, and makes it searchable in the background. On a small laptop, allow a second or two for each 1,000 characters.

## Search it

By meaning:

```bash
curl http://localhost:9878/collections/handbook/search -H 'Content-Type: application/json' \
  -d '{ "query": "How do I book a holiday?", "limit": 1 }'
```

Only in documents with a certain label:

```bash
curl http://localhost:9878/collections/handbook/search -H 'Content-Type: application/json' \
  -d '{ "query": "Who do I call?", "filter": { "topic": "it" } }'
```

Only in documents that contain an exact name or code:

```bash
curl http://localhost:9878/collections/handbook/search -H 'Content-Type: application/json' \
  -d '{ "query": "Which printer is this for?", "contains": ["TN-2420"] }'
```

In the answer:

- `results` has the best matches first. `chunk` is the part of the document that matched, and `headings` are the ones above it, if there are any.
- `complete` is `true` if this is every match. If it's `false`, `stopped_by` says why:
    - `limit`: there are more than you asked for. That's normal if you only want the best few.
    - `waiting`: some text can't be searched yet. Ask again soon.
    - `failed`: some documents couldn't be processed. `GET /collections/handbook` lists them.

**There is always a best match, even if nothing fits.** `score` says how close the meaning is, but has no fixed scale. Try some real questions before choosing a cut-off.

## From code

Save this as `search.mjs`:

```js
// search.mjs
const COLLECTION = 'http://localhost:9878/collections/handbook';

async function send(method, path, body) {
  const response = await fetch(COLLECTION + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${response.status}: ${await response.text()}`);
  return response.json();
}

await send('PUT', '/documents', {
  wait: true,
  documents: [{ id: 'visitors', text: 'Visitors sign in at reception and wear a badge.' }],
});
const { results } = await send('POST', '/search', { query: 'What should guests do when they arrive?', limit: 3 });
for (const { id, chunk, score } of results) console.log(`${score.toFixed(2)}  ${id}: ${chunk}`);
```

```bash
node search.mjs
```

## Give the passages to a language model

local-search finds text, but doesn't write answers. Send your language model the question and the results together, for example:

```text
Answer the question using only these notes. If they don't say, say so.

Notes:
[leave] Ask your manager for time off at least two weeks ahead.

Question: How do I book a holiday?
```

Including the ids lets the model say where its answer came from. [Connecting a language model](language-model.md) has the code, and how to get better answers.

## Keep it up to date

**When text changes,** send it again with the same `id`. Unchanged text isn't processed again, so it's fine to send everything. **When it's gone,** delete it:

```bash
curl -X DELETE http://localhost:9878/collections/handbook/documents/visitors
```

**To back up a collection:**

```bash
curl -f http://localhost:9878/collections/handbook/export -o handbook.jsonl
```

To load it on another computer, or replace what is there:

```bash
curl -f 'http://localhost:9878/collections/handbook/import?mode=replace' \
  -H 'Content-Type: application/x-ndjson' --data-binary @handbook.jsonl
```

## Good to know

- **Long documents are split for you,** at their Markdown headings if they have any, and into parts of up to about 1,000 characters. Each part keeps the headings above it, which count when searching, and come back as `headings`. For a collection made before kit 0.18, [turn that on](https://github.com/vinnyvinnyvinny/local-search/blob/v0.11.0/API.md#put-collectionsname). **Each document appears once in the results, with its best part.** So store a long text, such as a book or an hour's meeting, as several documents: one for each page or section, with a label to say where it came from.
- **Is this already stored?** `POST /collections/NAME/check` finds text that says nearly the same thing.
- **Filters and collections don't keep people apart.** Anyone who can reach the service can read everything in it, so check who may see what in your app.
- **PDFs and Word files** need to be [turned into text](../pdf/README.md) first.

## More

[Every request](https://github.com/vinnyvinnyvinny/local-search/blob/v0.11.0/API.md) · [Settings](https://github.com/vinnyvinnyvinny/local-search#settings) · [When something goes wrong](README.md#when-something-goes-wrong)
