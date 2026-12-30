# Getting started

From nothing to a working request in about ten minutes, most of it downloading. Then pick the guide for the tool you need:

| I want to | Guide | Address on your computer |
|---|---|---|
| Find text by meaning, and by exact words | [local-search](search.md) | `http://localhost:9878` |
| Store links between things, and ask what is connected | [local-graph](graph.md) | `http://localhost:9875` |
| Turn speech into text | [local-transcribe](transcribe.md) | `http://localhost:9876` |
| Turn text into speech | [local-speak](speak.md) | `http://localhost:9879` |
| Turn text into embeddings, to compare or store myself | [local-embed](embed.md) | `http://localhost:9877` |
| Get text out of PDFs and Word files | [The document reader](../pdf/README.md) | `http://localhost:9873` |
| Answer questions from my own text | [Connecting a language model](language-model.md) | Your own model, or the kit's sample at `http://localhost:9874` |
| Turn text into links for local-graph | [Getting links from text](links-from-text.md) | The same |
| Use them all in one app, and go live | [Everything in one app](your-app.md) | |
| See an app that goes from a recording to a spoken answer | [An example app](voice-notes.md) | |

**Is an AI agent doing this for you?** Point it to [the pages for agents](../agents/README.md) instead, at this address:

```text
https://raw.githubusercontent.com/vinnyvinnyvinny/local-ai-kit/main/agents/README.md
```

## What you need

- **Docker with Compose 2.23.1 or newer.** Check with `docker compose version`. [Docker Desktop](https://docs.docker.com/get-started/get-docker/) includes it.
- **Git,** but only to put the services [inside your app](#4-put-it-inside-your-app).
- **Disk space:** about 7 GB for all five services and their models. local-search with local-embed needs about 1 GB.
- **For the code examples:** Node 22 or newer. They need no packages. Any language that can send web requests will do.

You don't need a graphics card, an account or an API key. Intel, AMD and ARM processors all work.

## 1. Start the services

<!-- not run by the test -->
```bash
mkdir local-ai-kit && cd local-ai-kit
curl -fLO https://github.com/vinnyvinnyvinny/local-ai-kit/releases/latest/download/compose.yaml
docker compose up -d
```

That one file has everything in it. To start only what you need, name it. For example, this starts local-search, and the local-embed it depends on:

<!-- not run by the test -->
```bash
docker compose up -d local-search
```

### Choose what runs, and change settings

Settings go in a file called `.env`, next to `compose.yaml`. This downloads one with every setting listed. Each has a `#` in front, so nothing changes yet. **If you already have a `.env`, don't run this, as it replaces yours:** copy the lines you need [from the list](../.env.example) instead.

<!-- not run by the test -->
```bash
curl -fL -o .env https://github.com/vinnyvinnyvinny/local-ai-kit/releases/latest/download/env.example
```

Remove the `#` in front of the ones you want, fill in their values, then run `docker compose up -d` again. For example:

```text
# Leave out local-transcribe, and don't download it.
TRANSCRIBE_COPIES=0
TRANSCRIBE_PULL=never

# Add the document reader, for PDFs and Word files.
COMPOSE_PROFILES=documents
```

## 2. Wait for the models

The services start in seconds, but their models take longer to download the first time: 138 MB for local-embed, 65 MB for local-speak and 630 MB for local-transcribe. local-graph doesn't use one. To check:

```bash
curl http://localhost:9878/health
```

`"model_ready": true` means it's ready. The other services answer at the same address on their own ports.

## 3. Send your first request

Store two notes in local-search:

```bash
curl -X PUT http://localhost:9878/collections/notes/documents -H 'Content-Type: application/json' -d '{
  "wait": true,
  "documents": [
    { "id": "bins", "text": "Bins go out on Tuesday evening." },
    { "id": "boiler", "text": "The boiler was last serviced in March." }
  ]
}'
```

Then ask a question that shares no important words with the answer:

```bash
curl http://localhost:9878/collections/notes/search -H 'Content-Type: application/json' \
  -d '{ "query": "When do I put the rubbish out?", "limit": 1 }'
```

The answer is the note about the bins. **That's it: everything works.** Each service also has a page to try it, at its address above.

## 4. Put it inside your app

So far, the services run on their own, and any app on your computer can use them. If your app runs in Docker Compose, they can start and stop with it instead. People who install your app then get them too.

This is a whole app, in two files. Make a new folder, and save this as `compose.yaml`:

```yaml
# compose.yaml
include:
  - https://github.com/vinnyvinnyvinny/local-ai-kit.git#v0.19.0:search

services:
  app:
    image: node:24-bookworm-slim
    command: node /app/app.mjs
    volumes:
      - ./app.mjs:/app/app.mjs:ro
    environment:
      - SEARCH_URL=http://local-search:9878
    depends_on:
      local-search: { condition: service_healthy }
```

Save this next to it, as `app.mjs`:

```js
// app.mjs
const SEARCH = process.env.SEARCH_URL ?? 'http://localhost:9878';

async function request(method, path, body) {
  const response = await fetch(SEARCH + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${response.status}: ${await response.text()}`);
  return response.json();
}

// The first time, the model may still be downloading.
while (!(await request('GET', '/health')).model_ready) {
  console.log('Waiting for the model...');
  await new Promise((done) => setTimeout(done, 3000));
}

await request('PUT', '/collections/notes/documents', {
  wait: true,
  documents: [
    { id: 'bins', text: 'Bins go out on Tuesday evening.' },
    { id: 'boiler', text: 'The boiler was last serviced in March.' },
  ],
});
const { results } = await request('POST', '/collections/notes/search', { query: 'When do I put the rubbish out?', limit: 1 });
console.log(results[0].chunk);
```

Then run it:

```bash
docker compose run --rm app
```

Inside Docker, the address is the service's name, such as `http://local-search:9878`, not `localhost`. To add another service, add its folder to `include`: `embed`, `graph`, `speak`, `transcribe`, `pdf` or `llm`. For all of them together, see [Everything in one app](your-app.md).

To remove it, with its models and everything it stored:

```bash
docker compose down -v
```

## Let other devices connect

When the services [run on their own](#1-start-the-services), only your computer can reach them. To open them to your network, first make a key:

```bash
openssl rand -hex 32
```

Put both of these in a file called `.env` in the `local-ai-kit` folder, then run `docker compose up -d`:

```text
LOCAL_AI_BIND_ADDRESS=0.0.0.0
LOCAL_AI_API_KEY=your-key
```

From another device, use your computer's IP address, and send the key with every request:

<!-- not run by the test -->
```bash
curl http://192.168.1.20:9878/collections -H 'Authorization: Bearer your-key'
```

- **The services don't start without the key,** as anyone on your network could then use them, and read or delete what is stored.
- **Nothing is encrypted on its way,** including the key. Only do this on a network you trust, or put a proxy with HTTPS in front.
- **To connect by name instead of IP address,** add the name to `LOCAL_AI_ALLOWED_HOSTS`. Otherwise the answer is error `403`.
- **The document reader isn't included.** It can only be reached from your computer.

## When something goes wrong

| What you see | Why, and what to do |
|---|---|
| Error `503`, or `"model_ready": false` | The model is still downloading. Watch it with `docker compose logs -f local-embed`, or the name of another service |
| `connection refused` | The service isn't running. `docker compose ps` shows which are |
| `connection refused` from inside a container | There, `localhost` means the container itself. Use the service's name, such as `http://local-search:9878` |
| `port is already allocated` | Something else uses that port. Choose another in `.env`, such as `SEARCH_PORT=9978` |
| `No such image` | A tool is set not to download, such as with `TRANSCRIBE_PULL=never`, but isn't turned off. Delete that line, or add `TRANSCRIBE_COPIES=0` |
| Any error | The answer has a message in `error`, and a fixed name in `code` for your app to go by |
| Error `401` | An API key is set. Send it as `Authorization: Bearer YOUR_KEY` |
| Error `403` | The request came from a web page on another site, or used a host name the service doesn't know. Call it from your server, not from browser code. For another host name, set `LOCAL_AI_ALLOWED_HOSTS` |
| Error `400` | Something in the request is wrong. The message says what |
| A container stops and starts again | It may have run out of memory. With Docker Desktop, give Docker more in its settings |

To see what a service says:

<!-- not run by the test -->
```bash
docker compose logs --tail 50 local-search
```

## Everyday commands

Run these in the `local-ai-kit` folder:

<!-- not run by the test -->
```bash
docker compose ps        # What is running?
docker compose stop      # Stop everything. Models and data are kept
docker compose up -d     # Start again, or apply a change to .env
```

`docker compose down` is also safe, but **adding `-v` deletes the models and everything you stored.**

## Next

- **Build your app:** [Everything in one app, and going live](your-app.md).
- **Settings, API keys and updating:** see [Settings](settings.md) and [Updating](updating.md).
- **See everything work together:** [the demo](../README.md#try-it) answers a spoken question aloud.
