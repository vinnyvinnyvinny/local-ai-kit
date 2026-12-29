# local-embed: instructions for AI agents

Turns text into embeddings: lists of numbers that capture its meaning, so that texts with similar meanings have similar numbers. Use it to compare, group or sort texts, or to fill a vector database the person already has.

**To store text and search it, use [local-search](https://raw.githubusercontent.com/vinnyvinnyvinny/local-ai-kit/main/agents/search.md) instead.** It uses local-embed by itself, and does the storing, splitting and searching.

- **Address:** `http://localhost:9877`. From a container on the `local-ai-kit` network: `http://local-embed:9877`.
- **Not installed, or an error you can't explain?** Follow [the main page](https://raw.githubusercontent.com/vinnyvinnyvinny/local-ai-kit/main/agents/README.md) first.
- **Ready when** `GET /health` has `"model_ready":true`. The first time, that is after a 138 MB download.

## Make embeddings

```bash
curl -sS http://localhost:9877/embed -H 'Content-Type: application/json' \
  -d '{ "text": ["The invoice is overdue.", "Lunch is at one."], "task": "clustering", "dimensions": 64 }' -o embeddings.json
```

**Save the answer to a file, as above.** It is thousands of numbers, and there is no use in reading them. It looks like this, with one list for each text, in the same order:

```text
{ "embeddings": [[0.0465, -0.0232, …], […]], "model": "nomic-embed-text-v1.5", "dimensions": 64, "count": 2 }
```

| Field | Default | |
|---|---|---|
| `text` | required | One text, or a list of up to 512. Each can have up to 4,000 tokens, or about 3,000 English words |
| `task` | `search_document` | What they are for. See below |
| `dimensions` | `768` | `64`, `128`, `256`, `512` or `768`. Fewer take less space, and are a little less accurate |

**`task` changes the numbers,** so choose the right one:

- `search_document` for texts that will be searched, and `search_query` for the question. Always use them as a pair.
- `clustering` for grouping texts, or finding similar ones.
- `classification` for sorting texts into known kinds.

## Compare texts

Multiply the numbers in the same places, and add them up. The highest total is the closest meaning, and 1 is the most it can be. Save this as `closest.py`. It needs nothing but Python:

```python
# closest.py
import json, urllib.request

def embed(texts, task):
    request = urllib.request.Request(
        "http://localhost:9877/embed",
        data=json.dumps({"text": texts, "task": task}).encode(),
        headers={"Content-Type": "application/json"},
    )
    return json.load(urllib.request.urlopen(request))["embeddings"]

texts = ["Bins go out on Tuesday evening.", "The boiler was last serviced in March."]
stored = embed(texts, "search_document")
[question] = embed(["When do I put the rubbish out?"], "search_query")
scores = [sum(a * b for a, b in zip(question, embedding)) for embedding in stored]
for score, text in sorted(zip(scores, texts), reverse=True):
    print(f"{score:.2f}  {text}")
```

```bash
python3 closest.py
```

Scores have no fixed scale, so compare them with each other. Before choosing a cut-off, look at some pairs that you know are alike, and some that aren't.

## Good to know

- **Never compare embeddings** from different models or with different `dimensions`. If either changes, make them all again.
- **Split long texts first,** into pieces of about 1,000 characters. One embedding for a whole report is too vague to find a detail in.
- **Requests can be up to 1 MB,** and are done one at a time. Send a lot of text in batches.

## Errors

| Status | `code` | What to do |
|---|---|---|
| `400` | `text_too_long`, `too_many_texts` | Split the text, or send fewer. Nothing was done |
| `400` | `missing_input`, `invalid_parameter`, `unsupported_dimensions` | Fix the request. **A misspelt field name is ignored, not refused,** so check that `task` and `dimensions` are right |
| `413` | `invalid_request` | Over 1 MB. Send fewer texts at a time |
| `503` | `model_not_downloaded` | It may still be downloading. Wait, then try again |

[Every request](https://raw.githubusercontent.com/vinnyvinnyvinny/local-embed/v1.7.0/API.md), including using it with OpenAI's libraries: set their base URL to `http://localhost:9877/v1`.
