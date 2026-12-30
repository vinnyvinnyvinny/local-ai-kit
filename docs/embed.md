# Using local-embed

Turn text into embeddings: lists of numbers that capture its meaning, so texts that mean similar things have similar numbers. Use it to compare, group or sort texts, or with a vector database you already have.

**If you want to store text and search it, use [local-search](search.md) instead.** It uses local-embed for you, and looks after the storing, splitting and searching.

## Install

In the [local-ai-kit](README.md#1-start-the-services) folder:

<!-- not run by the test -->
```bash
docker compose up -d local-embed
```

Or [inside your app](README.md#4-put-it-inside-your-app), include the `embed` folder. Its address there is `http://local-embed:9877`.

It downloads a 138 MB model the first time, and is ready when this says `"model_ready": true`:

```bash
curl http://localhost:9877/health
```

To compare two texts without code, open [localhost:9877](http://localhost:9877).

**If you set [an API key](settings.md#api-key),** send it with every request but `/health`: add `-H 'Authorization: Bearer YOUR_KEY'` to `curl`, or an `authorization` header in code. The samples here leave it out.

## Make an embedding

```bash
curl http://localhost:9877/embed -H 'Content-Type: application/json' \
  -d '{ "text": ["The invoice is overdue.", "Lunch is at one."], "dimensions": 64 }'
```

`embeddings` has one list for each text, in the same order.

| Field | Default | |
|---|---|---|
| `text` | required | One text, or a list of up to 512. Up to 4,000 tokens each, or about 3,000 English words |
| `task` | `search_document` | What the embedding is for. See below |
| `dimensions` | `768` | `64`, `128`, `256`, `512` or `768`. Fewer take less space, but are a little less accurate |

**`task` matters for search.** Use `search_document` for the texts you store, and `search_query` for what people ask. For sorting or grouping, use `classification` or `clustering`.

## From code

This finds the text closest in meaning to a question. Save it as `embed.mjs`:

```js
// embed.mjs
async function embed(text, task) {
  const response = await fetch('http://localhost:9877/embed', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, task }),
  });
  if (!response.ok) throw new Error(`${response.status}: ${await response.text()}`);
  return (await response.json()).embeddings;
}

// 1 means the same, and lower means less alike.
const similarity = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);

const texts = ['Bins go out on Tuesday evening.', 'The boiler was last serviced in March.'];
const stored = await embed(texts, 'search_document');
const [question] = await embed('When do I put the rubbish out?', 'search_query');

const scores = stored.map((embedding) => similarity(question, embedding));
console.log(texts[scores.indexOf(Math.max(...scores))]);
```

```bash
node embed.mjs
```

## With OpenAI's libraries

Install the library with `pip install openai`, in [a virtual environment](https://docs.python.org/3/library/venv.html) if Python asks for one. Then save this as `embed.py`:

```python
# embed.py
from openai import OpenAI

client = OpenAI(base_url="http://localhost:9877/v1", api_key="unused")
response = client.embeddings.create(
    model="nomic-embed-text-v1.5",
    input="When do I put the rubbish out?",
    extra_body={"task": "search_query"},
)
print(len(response.data[0].embedding))
```

```bash
python3 embed.py
```

With LangChain's `OpenAIEmbeddings`, also set `check_embedding_ctx_length=False` and `chunk_size=512`.

## Good to know

- **Don't mix embeddings** from different models or sizes, such as OpenAI's and these. They can't be compared, so make them all again when you switch.
- **Updates can change embeddings.** Before updating, the [changelog](https://github.com/vinnyvinnyvinny/local-embed/blob/main/CHANGELOG.md) says whether to make stored ones again.
- **Split long texts first.** One embedding for a whole report is too vague to find a detail in it.
- **Requests are limited to 1 MB,** and handled in turn. Send a lot of text in batches.

## More

[Every request](https://github.com/vinnyvinnyvinny/local-embed/blob/v1.7.0/API.md) · [Settings](https://github.com/vinnyvinnyvinny/local-embed#configuration) · [When something goes wrong](README.md#when-something-goes-wrong)
