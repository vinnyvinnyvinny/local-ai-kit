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

The demo and the document reader are off, and not downloaded, until you ask for them. Either start one by name, or have it start with everything else by putting this in `.env`:

```text
COMPOSE_PROFILES=documents,demo
```

### The demo

<!-- not run by the test -->
```bash
docker compose up -d demo
```

It uses the tools you already have, at [localhost:9870](http://localhost:9870), and needs all five. What you load into it goes in a collection of its own, `local-ai-kit-demo`, in local-search and local-graph. **Delete it** on the page removes that.

The only thing it adds is a language model: [MiniCPM5-2B](https://huggingface.co/openbmb/MiniCPM5-2B-GGUF) (1.6 GB, Apache 2.0), which runs without a graphics card and uses up to 3 GB of memory. On a two-core laptop processor from 2019, the sample questions took 15 to 30 seconds from start to finish. **A model this small makes mistakes,** and sometimes adds things the notes don't say. The page shows what it was given, so you can check.

To use a model you already have, put its details in `.env`. Any that accepts OpenAI's chat requests will do. The address must work from inside a container, so `localhost` won't. With an online model, your question and the notes and links it needs are sent to that service:

```text
DEMO_LLM_COPIES=0
DEMO_LLM_PULL=never
DEMO_LLM_URL=http://host.docker.internal:11434/v1
DEMO_LLM_MODEL=the-name-of-your-model
DEMO_LLM_API_KEY=only-if-it-needs-one
```

To turn the demo off, and delete its language model:

<!-- not run by the test -->
```bash
docker compose rm -sf demo demo-llm
docker volume rm local-ai-kit_demo-llm-models
```

If `.env` turns it on, remove that too.

### The document reader

<!-- not run by the test -->
```bash
docker compose up -d xberg-page
```

Its page is at [localhost:9873](http://localhost:9873). [The guide](../pdf/README.md#share-it-between-apps) shows how your apps can use it, and how to turn it off.

## API key

By default, only this computer or your app can connect, and no key is needed. `LOCAL_AI_BIND_ADDRESS=0.0.0.0` lets in anyone on your network, so set a key as well. Make one:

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
- Whoever has this key can use every service, and read, change and delete all that is stored. To limit that, [give a tool its own key](#a-key-for-each-tool), or give apps [a key that can only read](#a-read-only-key).
- **It isn't encrypted on its way.** Beyond this computer, use a network you trust, or put a proxy with HTTPS in front.
- If local-search uses a local-embed outside the kit that has another key, set `SEARCH_EMBED_API_KEY`.

[Let other devices connect](README.md#let-other-devices-connect) has the steps.

### A key for each tool

Any tool can have its own key, or none. Those you leave out use `LOCAL_AI_API_KEY`:

```text
LOCAL_AI_API_KEY=shared-key
GRAPH_API_KEY=only-for-local-graph
SPEAK_API_KEY=
```

Here local-graph has its own key, local-speak needs none, and the other three use the shared one. The names are `EMBED_API_KEY`, `GRAPH_API_KEY`, `SEARCH_API_KEY`, `SPEAK_API_KEY` and `TRANSCRIBE_API_KEY`.

- **Empty and left out are different.** `SPEAK_API_KEY=` turns the key off for local-speak. Without that line, it uses the shared key.
- You don't need a shared key. With only `GRAPH_API_KEY`, the other tools are open, unless there is [a read-only key](#a-read-only-key).
- **With `LOCAL_AI_BIND_ADDRESS=0.0.0.0`, anyone on your network can use a tool that has no key.** For local-graph and local-search, that includes deleting what is stored.
- local-search and the demo send each tool the right key by themselves. Your app needs the key of each tool that it uses.
- The document reader always uses `LOCAL_AI_API_KEY`.

### A read-only key

A second key can use the tools, but not change anything. Give it to apps, AI agents and people that don't need more. Make another key, and put it next to the main one:

```text
LOCAL_AI_API_KEY=main-key
LOCAL_AI_READ_API_KEY=read-only-key
```

- **In local-graph and local-search,** it can search, ask questions, list and export, but not add, change or delete anything. It can read everything that is stored: it protects against damage, not against seeing things.
- **In local-embed, local-speak and local-transcribe,** it can do everything except change their models or voices. local-transcribe only uses models that are already downloaded.
- Anything else answers `403`, with the code `read_only_key`. The browser pages work with it, and hide what it can't do.
- It must be different from the main key, or the tools don't start.

**A tool can have its own,** or none: `EMBED_READ_API_KEY`, `GRAPH_READ_API_KEY`, `SEARCH_READ_API_KEY`, `SPEAK_READ_API_KEY` and `TRANSCRIBE_READ_API_KEY`. Those you leave out use `LOCAL_AI_READ_API_KEY`, and empty means none.

**Without a main key, a tool is read-only for everyone.** With only `LOCAL_AI_READ_API_KEY`, every request to any of the tools needs that key, and nobody can make changes. To store data, or choose models, set a main key too. The tools still download the models they start with.

What each tool does, depending on its own settings and the shared ones:

| Main key | Read-only key | The tool |
|---|---|---|
| Set | Set | Needs a key. Only the main one can make changes |
| Set | None | Needs the main key |
| Left out | Set | Needs the read-only key. Nobody can make changes |
| Left out | None | Is open to anyone who can connect |
| Turned off, as in `SPEAK_API_KEY=` | Shared, or none | Is open to anyone who can connect |
| Turned off, as in `SPEAK_API_KEY=` | Its own, such as `SPEAK_READ_API_KEY=a-key` | Needs the read-only key. Nobody can make changes |

"Left out" means that there is no shared main key either.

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
