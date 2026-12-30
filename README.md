# local-ai-kit

**The local building blocks for AI apps.** Five small services that run on your own computer, set up to work together. Your app just sends them web requests:

| Tool | What it does | Guide |
|---|---|---|
| [local-search](https://github.com/vinnyvinnyvinny/local-search) | Stores text and finds it by meaning, and by exact names and words | [Guide](docs/search.md) |
| [local-graph](https://github.com/vinnyvinnyvinny/local-graph) | Stores how things are connected, and finds what is linked to what | [Guide](docs/graph.md) |
| [local-transcribe](https://github.com/vinnyvinnyvinny/local-transcribe) | Speech to text | [Guide](docs/transcribe.md) |
| [local-speak](https://github.com/vinnyvinnyvinny/local-speak) | Text to speech | [Guide](docs/speak.md) |
| [local-embed](https://github.com/vinnyvinnyvinny/local-embed) | Text to embeddings, which capture its meaning. local-search uses it for you | [Guide](docs/embed.md) |

There is also an optional [document reader](pdf/README.md), which gets the text out of PDFs and Word files, and an optional [sample language model](docs/language-model.md), which writes answers.

**The five tools don't write answers.** For that, your app uses a language model: one of your choice, on your computer or online, or the small [sample](docs/language-model.md) that the kit can run, to try things out. If it is an online one, whatever your app sends it does leave your computer.

Your data stays on your computer, there is no charge for each request, and once the models are downloaded, it all works offline.

## Why use this

You're building an app, and one part of it needs AI. The kit gives you that part ready to use, so you can work on what makes your app different:

| You're building | You'd have to | With the kit |
|---|---|---|
| **A notes app** that finds things however people word them | Split the text, make embeddings, run a vector database, add word search, and redo it all when text changes | Send the text, then the question. It handles the rest |
| **A chatbot** that answers from your company's documents | Read PDFs and scans, notice pages that didn't work, and find the right passages for the model | The document reader and local-search do this. You add the model and the chat |
| **A stock system** that must list *every* machine a supplier affects | Run a graph database, write the queries, and work out if the list is complete | Send the links, and ask. Every answer says if it's complete, and if links lead further than you looked, and shows why each item is there |
| **A meeting recorder** | Convert audio formats, cut up long recordings, run a speech model, and make subtitles | Send the file. You get text, times or subtitles |
| **An assistant** that talks | Run a speech model, and pick voices and audio formats | Send the text. You get the sound |

You also get API keys, limits on which stored data each app can open, backups of it, and a page to try each tool. They all install together, and work the same on Intel, AMD and ARM.

**It may not suit you** if:

- you only need one of these, and already use an online service for it
- you can't use Docker
- you need live transcription while someone is speaking: local-transcribe takes finished recordings
- many people will use it at the same moment: transcribing and speaking are done one job at a time, which suits a household, a team or a small business

**It hasn't reached version 1.0.0,** so an update [can still change things](docs/updating.md#what-stays-the-same). Your app only gets a new version when you choose to.

[![The demo page: sample notes and links are loaded, then a question about a supplier is asked aloud, turned into text, looked up in the notes and links, answered in writing, and read aloud](demo/demo.gif)](#try-it)

## Install

You need [Docker](https://docs.docker.com/get-started/get-docker/) with Compose 2.23.1 or newer, about 7 GB of disk space, and about 6 GB of memory for all five. They use about 0.5 GB when they have nothing to do. You don't need a graphics card.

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

The demo needs a language model to write its answers, so it starts the kit's small sample one: a 1.6 GB download. It makes mistakes. [Use another model, or turn the demo off](docs/settings.md#the-demo).

Each tool also has a page of its own: [local-search](http://localhost:9878), [local-graph](http://localhost:9875), [local-transcribe](http://localhost:9876), [local-speak](http://localhost:9879) and [local-embed](http://localhost:9877).

## Use it in your app

- **[Getting started](docs/README.md)** goes from a first request to a working app, and shows how to include the tools in your app, so that they start and stop with it.
- **[Everything in one app, and going live](docs/your-app.md):** all the tools in one Compose file, and what to check before other people use it.
- **[An example app](docs/voice-notes.md)** puts the five tools together, from a recording to a spoken answer.
- **The guide for each tool,** in the table above, has code to copy.
- **[Connecting a language model](docs/language-model.md)** answers questions from your own text.
- **[Getting links from text](docs/links-from-text.md)** fills local-graph from notes and documents.
- **[Settings](docs/settings.md):** turning tools off, API keys, and letting other devices connect.
- **[Updating](docs/updating.md),** and what won't change from version 1.0.0 on.

local-embed, local-speak and local-transcribe also accept the same requests as OpenAI's API, so its libraries work with them.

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

The kit and the five tools are MIT. The models they download have licences of their own:

| Used by | Model | Licence |
|---|---|---|
| local-search and local-embed | nomic-embed-text-v1.5 | Apache 2.0 |
| local-speak | Phonon 31m | Apache 2.0 |
| local-transcribe | Parakeet TDT 0.6B v3 | CC BY 4.0: credit NVIDIA if you share it or build on it |
| The sample language model | MiniCPM5-2B | Apache 2.0 |

These are the ones used unless you choose others. [local-speak](https://github.com/vinnyvinnyvinny/local-speak#models) and [local-transcribe](https://github.com/vinnyvinnyvinny/local-transcribe#models) list the rest, some of which have more limits. The document reader is made by others: see [its guide](pdf/README.md).

To work on the kit itself, see [CONTRIBUTING.md](CONTRIBUTING.md).
