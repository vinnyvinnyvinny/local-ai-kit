# local-ai-kit

**The local building blocks for AI apps.** Five small services that run on your own computer, set up to work together. Your app just sends them web requests:

| Tool | What it does | Guide |
|---|---|---|
| [local-search](https://github.com/vinnyvinnyvinny/local-search) | Stores text and finds it by meaning, and by exact names and words | [Guide](docs/search.md) |
| [local-graph](https://github.com/vinnyvinnyvinny/local-graph) | Stores how things are connected, and finds what is linked to what | [Guide](docs/graph.md) |
| [local-transcribe](https://github.com/vinnyvinnyvinny/local-transcribe) | Speech to text | [Guide](docs/transcribe.md) |
| [local-speak](https://github.com/vinnyvinnyvinny/local-speak) | Text to speech | [Guide](docs/speak.md) |
| [local-embed](https://github.com/vinnyvinnyvinny/local-embed) | Text to embeddings, which capture its meaning. local-search uses it for you | [Guide](docs/embed.md) |

There is also an optional [document reader](pdf/README.md), which gets the text out of PDFs and Word files.

Your data stays on your computer, there is no charge for each request, and once the models are downloaded, it all works offline.

[![The demo page: sample notes and links are loaded, then a question about a supplier is asked aloud, turned into text, looked up in the notes and links, answered in writing, and read aloud](demo/demo.gif)](#try-it)

## Install

You need [Docker](https://docs.docker.com/get-started/get-docker/) with Compose 2.23.1 or newer, and about 7 GB of disk space. You don't need a graphics card.

```bash
mkdir local-ai-kit && cd local-ai-kit
curl -fLO https://github.com/vinnyvinnyvinny/local-ai-kit/releases/latest/download/compose.yaml
docker compose up -d
```

To install only some of them, name them: `docker compose up -d local-search local-speak`.

## Try it

The demo answers a spoken question about some notes, using all five tools, and shows what each one does. In the same folder:

```bash
docker compose up -d demo
```

Then open **[localhost:9870](http://localhost:9870)**. The page says when everything is ready: the first time, the models take a while to download.

The kit has no language model, but the demo needs one to write its answers, so it adds a small one: a 1.6 GB download. It makes mistakes. [Use another model, or turn the demo off](docs/settings.md#the-demo).

Each tool also has a page of its own: [local-search](http://localhost:9878), [local-graph](http://localhost:9875), [local-transcribe](http://localhost:9876), [local-speak](http://localhost:9879) and [local-embed](http://localhost:9877).

## Use it in your app

- **[Getting started](docs/README.md)** goes from a first request to a working app, and shows how to include the tools in your app, so that they start and stop with it.
- **The guide for each tool,** in the table above, has code to copy.
- **[Settings](docs/settings.md):** turning tools off, API keys, and letting other devices connect.
- **[Updating](docs/updating.md),** and what won't change from version 1.0.0 on.

local-embed, local-speak and local-transcribe also accept the same requests as OpenAI's API, so its libraries work with them.

**You bring the language model.** None of the tools writes answers. For that, your app uses a model of your choice. If it is an online one, whatever your app sends it does leave your computer.

## Set it up with an AI agent

Give your agent this, and say what you want it to be able to do. [Its pages](agents/README.md) explain how to choose, install and use each tool, and when to ask you first:

```text
Read https://raw.githubusercontent.com/vinnyvinnyvinny/local-ai-kit/main/agents/README.md with curl and follow it.
I want you to be able to: remember our decisions between sessions, and search them.
```

## Remove it

```bash
docker compose --profile '*' down -v
```

**This deletes the models and everything you stored.** Leave out `-v` to keep them.

## Licence

MIT. The tools and their models have licences of their own: see their repositories. To work on the kit itself, see [CONTRIBUTING.md](CONTRIBUTING.md).
