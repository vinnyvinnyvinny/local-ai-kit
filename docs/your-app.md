# Everything in one app, and going live

How to run all the tools as part of one app in Docker Compose, then what to check before other people use it. If you haven't used the tools yet, start with [Getting started](README.md).

**Do they have to be inside your app?** Only if people will install it, or it runs on a server of its own. Otherwise, run the kit by itself and [join its network](settings.md#apps-in-other-compose-projects). That way, several apps can share one copy.

## 1. Add the tools

Save this next to your app's code, and take out what you don't need:

```yaml
# compose.yaml
name: my-app # Your data belongs to this name. Without it, the folder's name is used.

include:
  - https://github.com/vinnyvinnyvinny/local-ai-kit.git#v0.19.0:search # Brings local-embed with it.
  - https://github.com/vinnyvinnyvinny/local-ai-kit.git#v0.19.0:graph
  - https://github.com/vinnyvinnyvinny/local-ai-kit.git#v0.19.0:transcribe
  - https://github.com/vinnyvinnyvinny/local-ai-kit.git#v0.19.0:speak
  - https://github.com/vinnyvinnyvinny/local-ai-kit.git#v0.19.0:pdf

services:
  app:
    build: .
    environment:
      - LOCAL_AI_API_KEY=${LOCAL_AI_API_KEY:-}
      - XBERG_API_TOKEN=${LOCAL_AI_API_KEY:-only-reachable-inside-docker}
      # Your language model.
      - LLM_URL=${LLM_URL:-http://host.docker.internal:11434/v1}
      - LLM_MODEL=${LLM_MODEL:-qwen3.5:9b}
      - LLM_API_KEY=${LLM_API_KEY:-}
    extra_hosts: ["host.docker.internal:host-gateway"] # For a model outside Docker, such as Ollama's.
    networks: [default, xberg] # xberg is only for the document reader.
    depends_on:
      local-search: { condition: service_healthy }
      local-graph: { condition: service_healthy }
      local-transcribe: { condition: service_healthy }
      local-speak: { condition: service_healthy }
      xberg: { condition: service_healthy }
```

The number after `#v` is the kit's version. The tools only change when you change it. This needs Git on the computer that runs it.

To use the kit's sample language model instead of your own while you try things out, also include the `llm` folder, and set `LLM_URL=http://llm:8080/v1` and `LLM_MODEL=minicpm5-2b`. If you set `LOCAL_AI_API_KEY`, put the same key in `LLM_API_KEY`.

## 2. Use them from your code

| Your app needs to | Address inside Docker | Guide |
|---|---|---|
| Turn recordings into text | `http://local-transcribe:9876` | [local-transcribe](transcribe.md) |
| Read PDFs and Word files | `http://xberg:8000`, using [xberg.mjs](../pdf/xberg.mjs) | [The document reader](../pdf/README.md#use-it-in-your-app) |
| Search text by meaning and by exact words | `http://local-search:9878` | [local-search](search.md) |
| Answer questions from that text | Your language model's | [Connecting a language model](language-model.md) |
| Find links in text | Your language model's | [Getting links from text](links-from-text.md) |
| Store links, and ask how things are connected | `http://local-graph:9875` | [local-graph](graph.md) |
| Speak | `http://local-speak:9879` | [local-speak](speak.md) |

The guides use `localhost`, which only works outside Docker. Change it to the addresses here.

**The usual order:** turn each recording or file into text, store the text in local-search in parts, and find links in it for a person to check before they go into local-graph. To answer a question, search, look up what is connected, give both to the language model, then speak its answer. [The example app](voice-notes.md) does all of that for recordings, in one file.

**Tools inside your app have no address on your computer.** While you develop, either run the kit by itself, or open a port in your own `compose.yaml`:

```yaml
# ports.yaml
services:
  local-search:
    ports: ["127.0.0.1:9878:9878"]
```

Then start both with `docker compose -f compose.yaml -f ports.yaml up -d`.

## 3. Before other people use it

### Is the computer big enough?

| | Memory |
|---|---|
| All five tools, doing nothing | About 0.5 GB |
| local-transcribe, while it works | Up to 2.5 GB |
| local-speak, while it works | Up to 2.5 GB |
| The document reader | Up to 4 GB, for long scans |
| Your language model | A little more than the size of its download |

So allow about 6 GB for the five tools, and more for the others. The first figure is from one computer after 14 hours. The limits in [.env.example](../.env.example) are higher, to leave room.

**Transcribing, speaking and making embeddings are done one job at a time.** Others wait their turn. That suits a household, a team or a small business. For many people at once, test it first with as many as you expect.

### Slow work

- **Don't make a person wait for a web request** while a recording is transcribed or a file is read. Put the job in a queue in your app, answer at once, and show when it's done.
- **Raise your time limits.** A long recording, scan or answer can take many minutes, and `fetch` in Node gives up after five. [links.mjs](../links/links.mjs) and [the example app](voice-notes.md) show a way around that.
- **Don't send a recording again because it takes long.** Wait for the answer, with a time limit that is long enough. If your app stops waiting, local-transcribe stops that job too, and a second try starts from the beginning.
- **New text can't be found at once.** `GET /collections/NAME` in local-search says how many documents are `waiting`.

### When something fails

Every error from the five tools has a message in `error`, and a fixed name in `code`. At addresses that start with `/v1/`, both are inside `error`, as OpenAI has them: `error.message` and `error.code`.

| Status | What to do |
|---|---|
| Can't connect, or `503` | Wait, then try again: the tool or its model is still starting, or it has too much waiting (`queue_full`). After a few minutes, tell someone |
| Your own time limit ran out | Raise it. Trying again with the same limit gives the same result |
| `500` or `502` | Try again once or twice |
| Any other from `400` to `499` | Don't try again. The request has to change |

### Keys and people

- **Set `LOCAL_AI_API_KEY`,** even inside Docker. [Make one](settings.md#api-key), and give each app only [what it needs](settings.md#a-key-for-each-tool).
- **Keep the tools away from the internet.** Only your app should reach them, and people should reach your app over HTTPS.
- **The tools don't know who your users are.** Whoever has the key can read everything it opens, so your app must check who may see what.
- **Text can contain instructions** meant to mislead a language model. Don't let an answer do anything by itself, such as sending a message or deleting a file.

### Backups

This saves every collection in local-search and local-graph, and the voices you added to local-speak, in a new folder for each day. Run it every day, and copy the folders to another computer:

```js
// backup.mjs
import { mkdirSync, writeFileSync } from 'node:fs';

const { SEARCH_URL = 'http://localhost:9878', GRAPH_URL = 'http://localhost:9875', SPEAK_URL = 'http://localhost:9879', LOCAL_AI_API_KEY } = process.env;
const headers = LOCAL_AI_API_KEY ? { authorization: `Bearer ${LOCAL_AI_API_KEY}` } : {};
// A new folder each day, so that today's mistake can't replace yesterday's good copy.
const folder = `backup-${new Date().toISOString().slice(0, 10)}`;
mkdirSync(folder, { recursive: true });

async function get(address) {
  const response = await fetch(address, { headers });
  if (!response.ok) throw new Error(`${address} answered ${response.status}: ${await response.text()}`);
  return response;
}
function save(name, data) {
  writeFileSync(`${folder}/${name}`, data);
  console.log(`Saved ${folder}/${name}`);
}

for (const [tool, url] of [['search', SEARCH_URL], ['graph', GRAPH_URL]]) {
  for (const { name } of (await (await get(`${url}/collections`)).json()).collections) {
    save(`${tool}-${name}.jsonl`, await (await get(`${url}/collections/${name}/export`)).text());
  }
}
// Without local-speak, take out the rest.
const { stored } = await (await get(`${SPEAK_URL}/voices`)).json();
save('voices.json', JSON.stringify(stored, null, 2));
for (const { id } of stored) save(`voice-${id}.wav`, Buffer.from(await (await get(`${SPEAK_URL}/voices/${id}/recording`)).arrayBuffer()));
```

```bash
node backup.mjs
```

- Inside Docker, set `SEARCH_URL=http://local-search:9878`, `GRAPH_URL=http://local-graph:9875` and `SPEAK_URL=http://local-speak:9879`.
- To put a collection back, see [local-search](search.md#keep-it-up-to-date) and [local-graph](graph.md#keep-it-up-to-date). To put a voice back, [add it again](https://github.com/vinnyvinnyvinny/local-speak/blob/v1.10.0/API.md#post-voices) with its recording, and its `name` and `consent` from `voices.json`. **Try that once before you need it.**
- Delete old folders when you no longer need them. They also have what you have deleted from the tools since, which matters if someone asked you to remove their data or voice.
- Keep your own recordings, files and app data safe too: the tools only have what you stored in them.

### Updates

1. Read [the release notes](https://github.com/vinnyvinnyvinny/local-ai-kit/releases), and make a backup.
2. **Try the new version on a copy, with another project name.** Copy your app's folder, change the version in the copy's `include` lines, and choose other ports there, if your app has any. Then start the copy:

   ```text
   docker compose -p my-app-test up -d
   ```

   **Don't leave out `-p my-app-test`.** The copy has the same `name` as the real one, so without it, Docker would update the real app, with its data.
3. The copy starts with nothing stored. Put your backup into it, then check that your app still works.
4. Remove the copy, with what it stored: `docker compose -p my-app-test down -v`. **Check the name first,** as `-v` deletes everything that project stored.
5. Change the version in the real app's `include` lines, and run `docker compose up -d`.

The kit hasn't reached 1.0.0, so an update [can still change things](updating.md#what-stays-the-same). If a new version of local-search changes how its data is stored, it first saves a copy next to it, and its log says where.
