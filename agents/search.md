# local-search: instructions for AI agents

Stores text, and finds it by meaning and by exact words. Use it for documents, or as your own memory between sessions.

- **Address:** `http://localhost:9878`. From a container on the `local-ai-kit` network: `http://local-search:9878`.
- **Not installed, or an error you can't explain?** Follow [the main page](https://raw.githubusercontent.com/vinnyvinnyvinny/local-ai-kit/main/agents/README.md) first.
- **Ready when** `GET /health` has `"model_ready":true`.

## How it is organised

- A **document** is a piece of text with an `id` you choose. Sending the same `id` again replaces it.
- A **collection** is a separate set of documents. It is made when you first use it. Names can have letters, numbers, dots, dashes and underscores.
- **Labels** are details to filter by. You choose the names. Values are text, numbers, true or false, or lists of those.

Look before you add, as other apps and sessions may use the same service:

```bash
curl -sS http://localhost:9878/collections
```

## Store text

```bash
curl -sS -X PUT http://localhost:9878/collections/agent-notes/documents \
  -H 'Content-Type: application/json' --data-binary @- <<'JSON'
{
  "wait": true,
  "documents": [
    { "id": "decision-database", "text": "We chose Postgres over MySQL because the reporting team already uses it.", "labels": { "kind": "decision", "date": "2026-12-01" } },
    { "id": "contact-printer", "text": "For printer problems, call Dana on extension 4410. The toner is TN-2420.", "labels": { "kind": "contact" } }
  ]
}
JSON
```

```json
{ "documents": 2, "queued": 2, "searchable": true }
```

- **`wait`** answers once the text can be searched, or after 30 seconds. If `searchable` is `false`, the text is saved, and becomes searchable by itself. For a lot of text, leave `wait` out.
- **`queued`** is how many had new text. Unchanged text costs nothing, so it is fine to send everything again.
- **Size:** a request can be up to 10 MB. Long documents are split for you. Allow a second or two for each 1,000 characters.
- **`text`** is plain text. Get it out of PDFs and Word files with [the document reader](https://raw.githubusercontent.com/vinnyvinnyvinny/local-ai-kit/main/agents/documents.md).

**To store files,** let a program write the JSON. Save this as `store.py`. It needs nothing but Python:

```python
# store.py
import json, sys, urllib.request

collection, *paths = sys.argv[1:]
documents = [{"id": path, "text": open(path, encoding="utf-8").read(), "labels": {"kind": "file"}} for path in paths]
documents = [document for document in documents if document["text"].strip()]  # Empty text is refused.
request = urllib.request.Request(
    f"http://localhost:9878/collections/{collection}/documents",
    data=json.dumps({"documents": documents}).encode(),
    headers={"Content-Type": "application/json"},
    method="PUT",
)
print(urllib.request.urlopen(request).read().decode())
```

```bash
echo 'The office is closed from 24 December to 2 January.' > holidays.md
python3 store.py agent-files holidays.md
```

It doesn't wait, so `searchable` is usually `false` at first.

## Search

```bash
curl -sS http://localhost:9878/collections/agent-notes/search \
  -H 'Content-Type: application/json' --data-binary @- <<'JSON'
{ "query": "Which database do we use, and why?", "limit": 1 }
JSON
```

```json
{
  "complete": false,
  "stopped_by": "limit",
  "results": [
    { "id": "decision-database", "headings": [], "chunk": "We chose Postgres over MySQL because the reporting team already uses it.", "score": 0.7634, "words": 0.0606, "labels": { "kind": "decision", "date": "2026-12-01" } }
  ]
}
```

Everything but `query` is optional:

| Field | What it does |
|---|---|
| `limit` | The most results to return, from 1 to 1,000. The default is 5 |
| `filter` | Only documents with these labels: `{ "kind": "contact" }`. Every label given must match. For a list, `{ "kind": ["contact", "decision"] }`, one is enough |
| `contains` | Only documents with these exact names, numbers or phrases: `["TN-2420"]`. Capitals don't matter. It finds whole words only |
| `ids` | Only these documents |
| `words_weight` | How much matching words count next to meaning, from 0 to 1. The default is 0.2 |

**Reading the answer:**

- `chunk` is the part of the document that fits best, up to about 1,000 characters. `headings` are the Markdown headings above it, outermost first. To read the whole document, use `GET /collections/NAME/documents/ID`, with any special characters in the id encoded. A document appears only once in the results, so store a long text as several, such as one for each section.
- **There is always a best match, even if nothing fits.** Read the text before you rely on it, and say so if it doesn't answer the question. `score` is how close the meaning is, but has no fixed scale.
- `complete` is `true` only if you have every match. Otherwise `stopped_by` says why:

| `stopped_by` | What to do |
|---|---|
| `limit` | Nothing, if you only wanted the best few. Without `filter`, `contains` or `ids`, every document counts as a match |
| `waiting` | Some text can't be searched yet. Ask again in a few seconds |
| `failed` | Some documents couldn't be processed. `GET /collections/NAME` lists them in `failed_ids`. Send them again |

**If you don't find something,** put the question another way, or use `contains` for a name or code. Then say that you didn't find it, rather than that it doesn't exist.

## Keep it up to date

**Before adding something you learned,** check whether it is there already:

```bash
curl -sS http://localhost:9878/collections/agent-notes/check \
  -H 'Content-Type: application/json' --data-binary @- <<'JSON'
{ "text": "Postgres was picked instead of MySQL, as reporting use it already.", "limit": 1 }
JSON
```

```json
{
  "complete": false,
  "stopped_by": "limit",
  "matches": [
    { "id": "decision-database", "headings": [], "chunk": "We chose Postgres over MySQL because the reporting team already uses it.", "exact": false, "score": 0.9452, "shared_words": 0.5714, "labels": { "kind": "decision", "date": "2026-12-01" } }
  ]
}
```

If a match says the same thing, or something that is no longer true, send the new text with **the same `id`**. Two notes that disagree are worse than none. The text to check must be shorter than one chunk, about 1,000 characters.

**When something is gone,** delete it. Special characters in the id must be encoded, so `/` becomes `%2F`:

```bash
curl -sS -X DELETE http://localhost:9878/collections/agent-files/documents/holidays.md
```

This answers `204`, with no text. **When a file is renamed or removed, its old text stays until you delete it.**

**To list everything stored,** with one line of JSON for each document, after a first line about the collection:

```bash
curl -sS 'http://localhost:9878/collections/agent-notes/export?embeddings=false'
```

Without `?embeddings=false`, this is a backup that can be restored quickly. To delete a whole collection, use `DELETE /collections/NAME`. **It can't be undone, so ask first,** and offer to save a backup.

## Using it as your memory

- **One collection for each purpose,** with a clear name, such as `project-notes`.
- **One fact or decision in each document,** in a full sentence that makes sense by itself: "Dana prefers email to calls", not "prefers email".
- **Ids that you could work out again,** such as `contact-dana` or a file's path, so that you replace a note instead of adding another.
- **Labels for what you will filter by,** such as `kind`, `person` or `date`. Filters only match exact values, so they can't find "after June".
- **Search before you answer** questions about earlier work, and before you ask the person something they may have told you.
- Tell the person what you keep. Don't store passwords, keys, or private details they didn't ask you to keep.

To also get complete lists, such as everything that a person works on, add the links to [local-graph](https://raw.githubusercontent.com/vinnyvinnyvinny/local-ai-kit/main/agents/graph.md) with the same ids.

## Errors

| Status | `code` | What to do |
|---|---|---|
| `400` | `invalid_request` | Fix the request. A field name it doesn't know is refused too |
| `404` | `unknown_collection`, `unknown_document` | Check the name with `GET /collections` |
| `413` | `invalid_request` | Send fewer documents at a time |
| `503` | `model_not_downloaded`, `embed_unavailable` | local-embed isn't ready. Documents you have already sent are safe |

[Every request](https://raw.githubusercontent.com/vinnyvinnyvinny/local-search/v0.11.0/API.md), including restoring a backup and changing how text is split.
