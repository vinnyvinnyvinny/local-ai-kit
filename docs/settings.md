# Settings

All settings are optional, and work the same way:

1. Download [the list of settings](../.env.example) into the folder with your `compose.yaml`, as a file called `.env`. If you have a `.env` already, copy the lines you need instead:

   ```bash
   curl -fL -o .env https://github.com/vinnyvinnyvinny/local-ai-kit/releases/latest/download/env.example
   ```

2. Remove the `#` in front of the ones you want, and change them.
3. Run `docker compose up -d` again.

If the tools are [inside your app](README.md#4-put-it-inside-your-app), put `.env` next to your app's compose file.

## Turning tools off

To turn a tool off, set its number of copies to 0 in `.env`, then run `docker compose up -d`. If it is running, it is removed; its models and data are kept. Delete the line and run the command again to bring it back.

| Tool | Setting |
|---|---|
| local-embed | `EMBED_COPIES=0` |
| local-graph | `GRAPH_COPIES=0` |
| local-search | `SEARCH_COPIES=0` |
| local-speak | `SPEAK_COPIES=0` |
| local-transcribe | `TRANSCRIBE_COPIES=0` |

Docker still downloads the image of a tool that is turned off. To skip that too, which saves 3.3 GB for local-transcribe, add a second line, such as `TRANSCRIBE_PULL=never`. Delete both lines to bring the tool back.

## Using your own copy of a tool

This is useful while working on a new version of it, for example. To let your copy take the place of the kit's, turn the kit's off, then connect yours to the kit's network under the same name:

<!-- not run by the test -->
```bash
docker network connect --alias local-speak local-ai-kit YOUR_CONTAINER
```

Other containers then reach it at the usual address. Do this again whenever your container is recreated. If the tools are inside your app, use your app's network instead of `local-ai-kit`: `docker network ls` shows its name.

**There is only one local-embed in the kit.** local-search has none inside it, and shares the kit's. A second one exists only if you also run local-search from its own `docker-compose.yml`, outside the kit. That copy has its own `.env`, so `EMBED_COPIES` there and `EMBED_COPIES` here are separate settings.

local-search is the only tool that calls another one. If you only want it to use a different local-embed, you can give it the address instead:

```text
EMBED_COPIES=0
SEARCH_EMBED_URL=http://host.docker.internal:9877
```

The address must work from inside a container, so `localhost` won't. Everything that shares a local-embed waits its turn, so adding a lot of text to local-search slows down the others. Its README [says more](https://github.com/vinnyvinnyvinny/local-search#using-a-local-embed-you-already-have).

## Optional parts

The demo, the sample language model and the document reader are off, and not downloaded, until you ask for them. Either start one by name, or have it start with everything else by putting this in `.env`:

```text
COMPOSE_PROFILES=documents,demo
```

### The demo

<!-- not run by the test -->
```bash
docker compose up -d demo
```

It uses the tools you already have, at [localhost:9870](http://localhost:9870), and needs all five. What you load into it goes in a collection of its own, `local-ai-kit-demo`, in local-search and local-graph. **Delete it** on the page removes that.

It also starts [the sample language model](#the-language-model). On a two-core laptop processor from 2019, the sample questions took 15 to 30 seconds from start to finish. **A model this small makes mistakes,** and sometimes adds things the notes don't say. The page shows what it was given.

To use a model you already have, put its details in `.env`. Any that accepts OpenAI's chat requests will do. The address must work from inside a container, so `localhost` won't. With an online model, your question and the notes and links it needs are sent to that service:

```text
DEMO_LLM_COPIES=0
DEMO_LLM_PULL=never
DEMO_LLM_URL=http://host.docker.internal:11434/v1
DEMO_LLM_MODEL=the-name-of-your-model
DEMO_LLM_API_KEY=only-if-it-needs-one
```

To turn the demo off:

<!-- not run by the test -->
```bash
docker compose rm -sf demo
```

If `.env` turns it on, remove that too.

### The language model

<!-- not run by the test -->
```bash
docker compose up -d llm
```

This is a small sample, to try things out with until you [connect your own](language-model.md#use-another-model). It writes answers for your apps, at `http://localhost:9874/v1`, or `http://llm:8080/v1` from the kit's network. It accepts OpenAI's chat requests: [the guide](language-model.md) shows how to use it. The model is [MiniCPM5-2B](https://huggingface.co/openbmb/MiniCPM5-2B-GGUF) (1.6 GB, Apache 2.0), which runs without a graphics card and uses up to 3 GB of memory. For a larger one, use a program such as Ollama.

- If you set a shared [API key](#api-key), it needs one too. The main and read-only keys both work.
- Its errors have OpenAI's shape, not the kit's, as it is made by others.

To turn it off, and delete its model:

<!-- not run by the test -->
```bash
docker compose rm -sf llm
docker volume rm local-ai-kit_demo-llm-models
```

### The document reader

<!-- not run by the test -->
```bash
docker compose up -d xberg-page
```

Its page is at [localhost:9873](http://localhost:9873). [The guide](../pdf/README.md#share-it-between-apps) shows how your apps can use it, and how to turn it off.

## API key

By default, only this computer or your app can connect, and no key is needed. `LOCAL_AI_BIND_ADDRESS=0.0.0.0` lets in anyone on your network. It needs a key as well: without one, the tools don't start. Make one:

<!-- not run by the test -->
```bash
openssl rand -hex 32
```

Put it in `.env` as `LOCAL_AI_API_KEY=...` and run `docker compose up -d`. If you run the demo or the document reader, name them too, as they need the key: `docker compose up -d demo`. All the services then need it, and local-search sends it to local-embed by itself. Your app must send it with every request except `GET /health`:

```text
Authorization: Bearer YOUR_KEY
```

- OpenAI's libraries send it this way if you give it to them as their API key. The browser pages ask for it.
- To pass it to your app, add `LOCAL_AI_API_KEY=${LOCAL_AI_API_KEY:-}` to its `environment`, as [the example](../example/compose.yaml) does.
- Whoever has this key can use every service, and read, change and delete all that is stored. To limit an app, give it [a key that can only read](#a-read-only-key), [one that opens a single tool](#a-key-for-each-tool), or [one that opens some collections](#keys-for-some-collections).
- **It isn't encrypted on its way.** Beyond this computer, use a network you trust, or put a proxy with HTTPS in front.
- If local-search uses a local-embed outside the kit that needs a key, set `SEARCH_EMBED_API_KEY`. The kit's own keys aren't sent there.

[Let other devices connect](README.md#let-other-devices-connect) has the steps.

### A read-only key

A second key can use the tools, but not change anything. Give it to apps, AI agents and people that don't need more. Make another key, and put it next to the main one:

```text
LOCAL_AI_API_KEY=main-key
LOCAL_AI_READ_API_KEY=read-only-key
```

- **In local-graph and local-search,** it can search, ask questions, list and export, but not add, change or delete anything. It can read everything that is stored: it protects against damage, not against seeing things. For that, there are [keys for some collections](#keys-for-some-collections).
- **In local-embed, local-speak and local-transcribe,** it can do everything except change their models or voices. local-transcribe only uses models that are already downloaded.
- Anything else answers `403`, with the code `read_only_key`. The browser pages work with it, and hide what it can't do.
- It must be different from every main key, or the tools don't start.
- **Without a main key, nobody can make changes.** Every request then needs the read-only key. To store data, or choose models, set a main key too. The tools still download the models they start with.

### A key for each tool

The two keys above open all five tools. To let an app use only some of them, give it a key that opens just one tool:

```text
LOCAL_AI_API_KEY=main-key
LOCAL_AI_READ_API_KEY=read-only-key
GRAPH_API_KEY=change-only-local-graph
GRAPH_READ_API_KEY=read-only-local-graph
```

| Key | What it opens |
|---|---|
| `LOCAL_AI_API_KEY` | Everything, in all five tools |
| `LOCAL_AI_READ_API_KEY` | All five tools, without making changes |
| A tool's own, such as `GRAPH_API_KEY` | Everything, in that tool alone |
| A tool's own read-only one, such as `GRAPH_READ_API_KEY` | That tool alone, without making changes |

The names start with `EMBED_`, `GRAPH_`, `SEARCH_`, `SPEAK_` and `TRANSCRIBE_`. Two tools can have the same key, for an app that uses both.

- **The shared keys open every tool, even one that has its own.** So to limit an app, give it only the keys of the tools it needs.
- local-search and the demo send each tool the right key by themselves.
- The document reader always uses `LOCAL_AI_API_KEY`.

**To leave a tool open, say so.** `SPEAK_API_KEY=open` means that local-speak needs no key, and that anyone who can connect can do everything there. `LOCAL_AI_API_KEY=open` does that for every tool without a main key of its own.

**An empty key never opens anything:**

- **`GRAPH_API_KEY=` is the same as leaving it out.** The shared keys still count.
- **`GRAPH_READ_API_KEY=` turns the read-only key off in local-graph,** including the shared one. Only a main key works there then.

With `LOCAL_AI_BIND_ADDRESS=0.0.0.0`, anyone on your network can connect. A tool that then has no key, and isn't set to `open`, doesn't start, and its log says why. If you set `GRAPH_API_KEY` but no shared key, that goes for the other four.

### Keys for some collections

local-graph and local-search keep things in collections. To keep apps or AI agents out of each other's, give each a key that only opens its own. This asks a few questions, makes the keys, and saves them in `.env`:

<!-- not run by the test -->
```bash
docker compose run --rm apps
```

It can add an app, change what it can use, give it a new key, or remove it. Then run `docker compose up -d`, and give each app its key. If the two tools had no key before, it also makes a main one for you, in `GRAPH_API_KEY` and `SEARCH_API_KEY`.

You can also change the list by hand. Each line is an app: a name, a key, then the collections it can use, in both tools:

```text
LOCAL_AI_COLLECTION_KEYS='
recipes    KEY_1  recipes:write
work       KEY_2  work-*:write
assistant  KEY_3  recipes:read work-notes:read
'
```

Put `graph/` or `search/` before a collection to give access in that tool alone. This app can only read `recipes` in local-graph, but change it in local-search:

```text
assistant  KEY_3  graph/recipes:read search/recipes:write
```

- **`read`** lets it search, ask, list and export. **`write`** also lets it add, change and delete, including the whole collection. `work-*` is every name that starts with `work-`.
- Any other collection answers `403`, with the code `collection_not_allowed`, whether or not it exists.
- **The shared keys still open every collection,** even `LOCAL_AI_READ_API_KEY`. So take them out of an app that you want to limit.
- **These keys don't open the other three tools.** If those need a key, also give the app the tool's own, such as `SPEAK_READ_API_KEY`.
- **With any app in the list, local-graph and local-search always need a key.** The list must be right too, or they don't start: `docker compose logs local-graph` says which line is wrong.
- `GRAPH_COLLECTION_KEYS` and `SEARCH_COLLECTION_KEYS` are lists for one tool alone, beside the shared one. Empty means that no app's key works there.
- **This separates apps, not the people who use them.** If an app has several users, it must still check who can see what.
- If the tools are [inside your app](README.md#4-put-it-inside-your-app), the helper isn't there, so change the list by hand.

## Apps in other Compose projects

They can join the kit's network, then use `http://local-search:9878`, `http://local-graph:9875`, `http://local-transcribe:9876`, `http://local-speak:9879` and `http://local-embed:9877`:

<!-- not run by the test -->
```yaml
services:
  app:
    build: .
    networks: [default, local-ai-kit]

networks:
  local-ai-kit:
    external: true
```

## Telling speakers apart

This needs a Hugging Face token and a one-time setup: see [Who said what](transcribe.md#who-said-what).
