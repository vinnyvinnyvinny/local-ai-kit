# local-ai-kit

**The local building blocks for AI apps.** Search by meaning, links between things, transcription and speech for the app you are building, running on your own computer. Five small services, set up to work together with Docker Compose:

| Service | What it does | Address inside Docker | Default model | Image size |
|---|---|---|---|---|
| [local-embed](https://github.com/vinnyvinnyvinny/local-embed) | Text to embeddings, which capture its meaning | `http://local-embed:9877` | 138 MB | 0.5 GB |
| [local-graph](https://github.com/vinnyvinnyvinny/local-graph) | Stores how things are connected, and finds what is linked to what | `http://local-graph:9875` | None needed | 0.35 GB |
| [local-search](https://github.com/vinnyvinnyvinny/local-search) | Stores text and finds it by meaning, and by exact names and words | `http://local-search:9878` | Uses local-embed | 0.3 GB |
| [local-speak](https://github.com/vinnyvinnyvinny/local-speak) | Text to speech | `http://local-speak:9879` | 65 MB | 1.1 GB |
| [local-transcribe](https://github.com/vinnyvinnyvinny/local-transcribe) | Speech to text | `http://local-transcribe:9876` | 630 MB | 3.3 GB |

[![The demo page: sample notes and links are loaded, then a question about a supplier is asked aloud, turned into text, looked up in the notes and links, answered in writing, and read aloud](demo/demo.gif)](#try-the-demo)

*[The demo](#try-the-demo) answers a spoken question using all five services and a small language model. Recorded on a two-core laptop that was busy with other work, with the waits shortened. There is no sound here, but there is in the demo.*

**What they save you.** Each one takes care of a job you would otherwise build and look after yourself: choosing and running a model, keeping within memory limits, storing the results, and testing it all. Your app just sends web requests.

- **Let people ask questions about their own notes or documents:** local-search finds the right passages, and keeps its index up to date as the text changes.
- **Talk to your app, and hear it answer:** local-transcribe turns speech into text, and local-speak reads the reply aloud.
- **Answer questions about how things are connected:** local-graph gives exact answers, such as every machine that depends on one supplier, and says whether the list is complete. [An example with local-search](https://github.com/vinnyvinnyvinny/local-graph#together-with-the-rest-of-local-ai-kit).
- **Search recordings:** transcribe them with local-transcribe, then store the text in local-search.
- **Search PDFs and Word files:** [a guide](pdf/README.md) shows how to read them with Xberg, a separate free tool, then store the text in local-search. It has [a page to try it on your own files](pdf/README.md#try-it-in-your-browser), and [one setting](#the-document-reader) starts it with the kit.

**Your data stays on your computer,** and there is no charge for each request.

**You bring the language model.** None of these reasons or writes answers. For that, your app uses a model of your choice, such as one running locally, or a service like Claude. If you use an online one, whatever your app sends it does leave your computer.

Use any of them, or all five. Models are downloaded when a service first starts. After that, they work offline.

For search, you only need local-search: it brings local-embed with it. Use local-embed directly if you want to store and compare embeddings yourself.

**New here? Follow [Getting started](docs/README.md),** which goes from installing to a working app in a few steps. Then there is a guide for each tool, with code to copy: [local-embed](docs/embed.md), [local-graph](docs/graph.md), [local-search](docs/search.md), [local-speak](docs/speak.md), [local-transcribe](docs/transcribe.md) and [the document reader](pdf/README.md).

To see them work together first, [try the demo](#try-the-demo).

**To start all five,** download one file and run it:

```bash
mkdir local-ai-kit && cd local-ai-kit
curl -fO https://raw.githubusercontent.com/vinnyvinnyvinny/local-ai-kit/v0.10.0/compose.yaml
docker compose up -d
```

There are two ways to use them:

- **[Inside your app](#inside-your-app):** they start and stop with your app, and people who install it get them too.
- **[On their own](#on-their-own):** they run once on your computer, and several apps share them.

You need Docker with Compose 2.23.1 or newer.

## Try the demo

Ask a question aloud about some notes, and hear the answer. The page shows what each service does along the way, and the request it was sent.

```bash
git clone https://github.com/vinnyvinnyvinny/local-ai-kit.git
cd local-ai-kit
docker compose -f demo/compose.yaml up -d
```

Then open [http://localhost:9870](http://localhost:9870). The first time, it downloads the services and about 2.5 GB of models. The page says when each is ready.

1. **Load some data:** notes go to local-search, which uses local-embed, and links go to local-graph. There is a sample about a small café, or use your own.
2. **Ask:** speak, type or pick a question. local-transcribe writes down what you say.
3. **Watch:** local-search finds related notes, local-graph looks up what is connected, a language model writes an answer from those, and local-speak says it.

The language model is [MiniCPM5-2B](https://huggingface.co/openbmb/MiniCPM5-2B-GGUF) (1.6 GB, Apache 2.0), which runs without a graphics card. On a two-core laptop processor from 2019, the sample questions took 15 to 30 seconds from start to finish, and longer when the computer was busy. **A model this small makes mistakes,** and sometimes adds things the notes don't say. The page shows what it was given, so you can check.

To use another model, put its details in `demo/.env`. Any that accepts OpenAI's chat requests will do:

```bash
DEMO_LLM_COPIES=0
DEMO_LLM_URL=http://host.docker.internal:11434/v1
DEMO_LLM_MODEL=the-name-of-your-model
DEMO_LLM_API_KEY=only-if-it-needs-one
```

The address must work from inside a container, so `localhost` won't. With an online model, your question and the notes and links it needs are sent to that service.

To remove the demo, with its models and data:

```bash
docker compose -f demo/compose.yaml down -v
```

The code is in [demo/server.mjs](demo/server.mjs), and uses nothing but Node. For the shortest example of calling the services, see [example/](example).

## Inside your app

In your app's `compose.yaml`, include the services you need:

```yaml
include:
  - https://github.com/vinnyvinnyvinny/local-ai-kit.git#v0.10.0:embed
  - https://github.com/vinnyvinnyvinny/local-ai-kit.git#v0.10.0:transcribe

services:
  app:
    build: .
    environment:
      - EMBED_URL=http://local-embed:9877
      - TRANSCRIBE_URL=http://local-transcribe:9876
    depends_on:
      local-embed: { condition: service_healthy }
      local-transcribe: { condition: service_healthy }
```

The folders are `embed`, `graph`, `search`, `speak` and `transcribe`. `search` includes `embed`, so copy both if you copy it. Including them this way needs Git on the computer. To avoid that, copy the folders into your project and include `./embed/compose.yaml` instead.

Only your app can reach the services: they open no ports on the computer.

[example/](example) is a small app that uses them all. To try it:

```bash
docker compose -f example/compose.yaml run --rm app
```

To remove it afterwards, along with the models it downloaded:

```bash
docker compose -f example/compose.yaml down -v
```

### Wait for the models

"Healthy" means a service is running, but its model may still be downloading. Until `GET /health` says `"model_ready": true`:

- local-embed, local-search and local-speak answer with error 503. Text sent to local-search is kept, and becomes searchable later.
- local-transcribe keeps the request waiting until its model arrives.

local-graph has no model, so it is ready as soon as it is healthy.

Have your app check `model_ready`, as [the example](example/app.mjs) does, or try again after a 503.

## On their own

```bash
mkdir local-ai-kit && cd local-ai-kit
curl -fO https://raw.githubusercontent.com/vinnyvinnyvinny/local-ai-kit/v0.10.0/compose.yaml
docker compose up -d
```

That file has everything in it, so you don't need the rest of this repository. To change settings, or turn things off, also download the list of settings, then edit it and run `docker compose up -d` again:

```bash
curl -f -o .env https://raw.githubusercontent.com/vinnyvinnyvinny/local-ai-kit/v0.10.0/.env.example
```

To run only some of them, name them: `docker compose up -d local-embed local-speak`.

Each has a page to try it in your browser: [local-embed](http://localhost:9877), [local-graph](http://localhost:9875), [local-search](http://localhost:9878), [local-speak](http://localhost:9879) and [local-transcribe](http://localhost:9876). Apps on this computer use the same addresses.

An app in another Compose project can join the services' network, then use the addresses in the table at the top:

```yaml
services:
  app:
    build: .
    networks: [default, local-ai-kit]

networks:
  local-ai-kit:
    external: true
```

If you already run one of these services from its own repository, stop that copy first, or [change the port here](#settings). The kit keeps its own models and data, so it downloads the models again, and starts with nothing stored. To move what is in local-search or local-graph, export it from the old copy and import it into the new one.

### The document reader

The kit can also run [Xberg](https://github.com/xberg-io/xberg), a separate free tool that turns PDFs and Word files (`.docx`) into text. It is off by default, and not downloaded. To turn it on, put this in `.env`, then run `docker compose up -d`:

```bash
COMPOSE_PROFILES=documents
```

Its page is at [localhost:9873](http://localhost:9873). [The guide](pdf/README.md#share-it-between-apps) shows how your apps can use it, and how to turn it off again.

## Turning tools off, or using your own copy

To turn a tool off, set its number of copies to 0 in `.env`, then run `docker compose up -d`. If it is running, it is removed; its models and data are kept. Delete the line and run the command again to bring it back.

| Tool | Setting |
|---|---|
| local-embed | `EMBED_COPIES=0` |
| local-graph | `GRAPH_COPIES=0` |
| local-search | `SEARCH_COPIES=0` |
| local-speak | `SPEAK_COPIES=0` |
| local-transcribe | `TRANSCRIBE_COPIES=0` |

Docker still downloads the image of a tool that is turned off. To skip that too, which saves 3.3 GB for local-transcribe, add a second line, such as `TRANSCRIBE_PULL=never`. Delete both lines to bring the tool back.

This is useful when you run a tool yourself, such as while working on a new version of it. To let your copy take the place of the kit's, turn the kit's off, then connect yours to the kit's network under the same name:

```bash
docker network connect --alias local-speak local-ai-kit YOUR_CONTAINER
```

Other containers then reach it at the usual address. Do this again whenever your container is recreated. If the tools are inside your app, use your app's network instead of `local-ai-kit`: `docker network ls` shows its name.

**There is only one local-embed in the kit.** local-search has none inside it, and shares the kit's. A second one exists only if you also run local-search from its own `docker-compose.yml`, outside the kit. That copy has its own `.env`, so `EMBED_COPIES` there and `EMBED_COPIES` here are separate settings.

local-search is the only tool that calls another one. If you only want it to use a different local-embed, you can give it the address instead:

```bash
EMBED_COPIES=0
SEARCH_EMBED_URL=http://host.docker.internal:9877
```

The address must work from inside a container, so `localhost` won't. Everything that shares a local-embed waits its turn, so adding a lot of text to local-search slows down the others. Its README [says more](https://github.com/vinnyvinnyvinny/local-search#using-a-local-embed-you-already-have).

## Calling the services

local-embed, local-speak and local-transcribe accept the same requests as OpenAI's API, so its libraries work if you change the base URL. They insist on an API key: any will do, unless you [set one](#api-key).

| To | Base URL inside Docker | Request |
|---|---|---|
| Make embeddings | `http://local-embed:9877/v1` | `POST /embeddings` |
| Speak | `http://local-speak:9879/v1` | `POST /audio/speech` |
| Transcribe | `http://local-transcribe:9876/v1` | `POST /audio/transcriptions` |

local-search has [its own API](https://github.com/vinnyvinnyvinny/local-search/blob/main/API.md). To add text, then find it:

| To | Request | Body |
|---|---|---|
| Add | `PUT http://local-search:9878/collections/notes/documents` | `{"documents": [{"id": "bins", "text": "Bins go out on Tuesday."}]}` |
| Find | `POST http://local-search:9878/collections/notes/search` | `{"query": "When is rubbish day?"}` |

local-graph also has [its own API](https://github.com/vinnyvinnyvinny/local-graph/blob/main/API.md). To add links, then ask about them:

| To | Request | Body |
|---|---|---|
| Add | `PUT http://local-graph:9875/collections/home/links` | `{"source": "rota", "links": [{"from": "bins", "type": "done by", "to": "Sam"}], "allow_new_types": true}` |
| Ask | `POST http://local-graph:9875/collections/home/connected` | `{"from": "Sam", "steps": 1, "follow": {"done by": "in"}}` |

local-embed, local-speak and local-transcribe also have APIs of their own that do more. See their READMEs.

## Settings

All are optional, and listed in [.env.example](.env.example). Put them in a `.env` file next to your app's compose file, or next to this one if the services run on their own.

Telling speakers apart needs a Hugging Face token and a one-time setup. Follow [local-transcribe's instructions](https://github.com/vinnyvinnyvinny/local-transcribe#speaker-diarisation-setup-one-time), but use the service name `local-transcribe` in its commands instead of `transcribe`.

### API key

By default, only this computer or your app can connect, and no key is needed. `LOCAL_AI_BIND_ADDRESS=0.0.0.0` lets in anyone on your network, so set a key as well. Make one:

```bash
openssl rand -hex 32
```

Put it in `.env` as `LOCAL_AI_API_KEY=...` and run `docker compose up -d`. All the services then need it, and local-search sends it to local-embed by itself. Your app must send it with every request except `GET /health`:

```
Authorization: Bearer YOUR_KEY
```

- OpenAI's libraries send it this way if you give it to them as their API key. The browser pages ask for it.
- To pass it to your app, add `LOCAL_AI_API_KEY=${LOCAL_AI_API_KEY:-}` to its `environment`, as [the example](example/compose.yaml) does.
- There is one key for everything: whoever has it can use every service, and read all that is stored.
- **It isn't encrypted on its way.** Beyond this computer, use a network you trust, or put a proxy with HTTPS in front.
- If local-search uses a local-embed outside the kit that has another key, set `SEARCH_EMBED_API_KEY`.

## Updating

The services' versions are fixed in each release of this kit. To update, change the version in your `include` lines, or download the new version's `compose.yaml` over the old one, then run `docker compose up -d`. In a clone of this repository, run `git pull` instead. Your `.env` stays as it is. A new version of local-embed can change embeddings: its [changelog](https://github.com/vinnyvinnyvinny/local-embed/blob/main/CHANGELOG.md) says when to regenerate the ones you have stored. local-search does that by itself.

**To run the kit from `compose.yaml` alone,** you need 0.9 or later.

**To run the document reader with one setting,** you need 0.8 or later.

**To use local-graph,** you need 0.6 or later.

**To use an API key,** you need 0.5 or later. Earlier versions ignore it, and stay open.

**From 0.9 or earlier:** `complete` in local-search's answers is now `true` only if you have every match, and `more` is gone. If your app waits until `complete` is `true`, wait while `stopped_by` is `waiting` instead, or it could wait for ever.

**From 0.3 or earlier:** local-search now counts matching words as well as meaning, which changes the order of results. To keep the old order, set `SEARCH_WORDS_WEIGHT=0`. It also updates its stored data, which the kit's older versions then can't open. If you may want to go back, [export your collections](https://github.com/vinnyvinnyvinny/local-search#your-data) first.

**From 0.1:** local-transcribe's port inside Docker is now 9876 instead of 8080. In your app, change `http://local-transcribe:8080` to `http://local-transcribe:9876`. Its address on your computer stays the same.

`docker compose down` keeps the models and your data. **Adding `-v` deletes them, including everything stored in local-search and local-graph,** any voices you added to local-speak, and everything else your app keeps in Docker volumes.

## What stays the same

**This is the promise from version 1.0.0 on.** Until then, a new version can still change anything, and its [release notes](https://github.com/vinnyvinnyvinny/local-ai-kit/releases) say so.

Anything that would break an app written for 1.0.0 waits for 2.0.0. That covers:

- **Installing:** one `compose.yaml` to download, or a folder to include for each tool.
- **Addresses:** the services' names, their ports, and the `local-ai-kit` network.
- **Settings:** the names and defaults in [.env.example](.env.example).
- **The services' APIs:** they share [the same rules](CONVENTIONS.md) for errors, keys and complete answers. A new major version of any service, such as local-search 2.0.0, also means a new major version of the kit.
- **Your data:** updating keeps the models, and everything you stored.

**These can change at any time:**

- **The document reader,** including its settings and [xberg.mjs](pdf/xberg.mjs). It depends on Xberg, which is made by others and will change its addresses in version 2.
- The demo, the examples, and the browser pages.
- The order of search results, what a voice sounds like, and the exact words of a transcript.
- Embeddings you store yourself. The release notes say when they need making again.
- The oldest version of Docker Compose it works with. The release notes say if that changes.

**Going back to an older version isn't promised.** Export your collections before updating if you may want to.

## Testing

`scripts/test-consistency.sh` checks that the services follow [the rules they share](CONVENTIONS.md). It uses ports 19875 to 19879, and downloads 138 MB.

`scripts/test.sh` tests both ways of using the services, then removes what it made. It needs ports 19875 to 19879, and downloads about 970 MB of models. `scripts/test-demo.sh` does the same for the demo. It needs port 19870, and downloads about 2.5 GB. `scripts/test-pdf.sh` tests [reading PDFs and Word files](pdf/README.md). It needs port 19873, and downloads about 375 MB, plus local-search and local-embed. `scripts/test-docs.sh` runs the commands and code in [the guides](docs/README.md). It needs ports 19875 to 19879, and downloads about 970 MB of models. `scripts/test-upgrade.sh` stores data with the last release, updates to this copy, and checks that it is all still there. It uses the same ports, and downloads about 200 MB of models.

## Licence

MIT. The services and their models have licences of their own: see their repositories.
