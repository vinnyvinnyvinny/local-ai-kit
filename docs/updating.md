# Updating

The tools' versions are fixed in each release of this kit. [The release notes](https://github.com/vinnyvinnyvinny/local-ai-kit/releases) say what changed. To update, download the new `compose.yaml` over the old one, and start it again. Your settings, models and data stay as they are:

<!-- not run by the test -->
```bash
curl -fLO https://github.com/vinnyvinnyvinny/local-ai-kit/releases/latest/download/compose.yaml
docker compose up -d
```

If you use the demo or the document reader, start them again by name too. If the tools are inside your app, change the version in your `include` lines instead. That version is fixed on purpose, so that your app only changes when you decide.

**If you ran a tool from its own repository before,** stop that copy, or [give one of them another port](../.env.example). The kit keeps its own models and data, so it starts with nothing stored. To move what is in local-search or local-graph, export it from the old copy and import it into the new one.

A new version of local-embed can change embeddings: its [changelog](https://github.com/vinnyvinnyvinny/local-embed/blob/main/CHANGELOG.md) says when to regenerate the ones you have stored. local-search does that by itself.

## From an older version

**From 0.18 or earlier, if you left a main key empty,** such as `SPEAK_API_KEY=`, to need no key there: set it to `open` instead. Empty is now the same as left out, so the shared key counts. Before, removing a `#` by mistake could open a tool to everyone.

**From 0.18 or earlier, if other devices can connect** (`LOCAL_AI_BIND_ADDRESS=0.0.0.0`): a tool without any key doesn't start any more. Set `LOCAL_AI_API_KEY`, or set it to `open` to go on without one.

**From 0.18 or earlier, if you set `SEARCH_EMBED_URL`:** the kit's own keys aren't sent to that address any more. If it needs one, set `SEARCH_EMBED_API_KEY`.

**From 0.17 or earlier, if you use local-search:** it updates its stored data, which the kit's older versions then can't open. If you may want to go back, [export your collections](search.md#keep-it-up-to-date) first. New collections split long text at its Markdown headings, which finds the right part more often. Those you have don't change, until you [turn that on](https://github.com/vinnyvinnyvinny/local-search/blob/v0.12.0/API.md#put-collectionsname).

**From 0.17 or earlier, if you use the demo:** its language model is now a part of the kit that your apps can use too, called `llm` instead of `demo-llm`. Remove the old one with `docker compose up -d demo --remove-orphans`, or both stay in memory. The model isn't downloaded again, and your settings still work.

**From 0.10 or earlier:** the demo is now part of the kit, and uses the same tools. The old one kept its own copies of everything. To remove it, with its models and what you loaded into it:

<!-- not run by the test -->
```bash
docker compose -p local-ai-kit-demo down -v
```

**To use [a key for each tool](settings.md#a-key-for-each-tool), or [a read-only key](settings.md#a-read-only-key),** you need 0.12 or later. Earlier versions ignore them, so a tool that has only a key of its own stays open. For a read-only key in local-embed, local-speak or local-transcribe, you need 0.13 or later.

**To use [keys for some collections](settings.md#keys-for-some-collections),** you need 0.16 or later. Earlier versions ignore them, so if there is no other key, everything stays open.

**From 0.16 or 0.17, if you use keys for some collections:** rename the settings if they still have their old names. In `.env`, `LOCAL_AI_APP_KEYS` is now `LOCAL_AI_COLLECTION_KEYS`, and the same goes for `GRAPH_APP_KEYS` and `SEARCH_APP_KEYS`. [The helper](settings.md#keys-for-some-collections) stops until you do. local-graph and local-search don't start with the old names: `docker compose logs local-graph` says which to rename.

**From 0.13 or earlier, if you set `LOCAL_AI_READ_API_KEY`:** it now works in all five tools, not only local-graph and local-search.

- Whoever has it can now also use local-embed, local-speak and local-transcribe, but not change them. To prevent that, set `EMBED_READ_API_KEY=`, `SPEAK_READ_API_KEY=` and `TRANSCRIBE_READ_API_KEY=`, with nothing after them.
- If one of those three was open because no main key was set, it now needs this key, and is read-only. To keep it open, set `SPEAK_API_KEY=open`.

**From 0.14 or earlier, if a tool has a key of its own:** the shared keys now work in that tool too. Before, its own key replaced them.

- `LOCAL_AI_API_KEY` can now make changes in a tool that has its own main key, and `LOCAL_AI_READ_API_KEY` can read in one that has its own read-only key.
- If an app shouldn't have that, give it only the keys of the tools it needs, and then change the shared key it has now.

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
- **Settings:** the names and defaults in [.env.example](../.env.example).
- **The services' APIs:** they share [the same rules](../CONVENTIONS.md) for errors, keys and complete answers. A new major version of any service, such as local-search 2.0.0, also means a new major version of the kit.
- **Your data:** updating keeps the models, and everything you stored.

**These can change at any time:**

- **The document reader,** including its settings and [xberg.mjs](../pdf/xberg.mjs). It depends on Xberg, which is made by others and will change its addresses in version 2.
- The demo, the examples, the browser pages, and the wording of the guides.
- The order of search results, what a voice sounds like, and the exact words of a transcript.
- Embeddings you store yourself. The release notes say when they need making again.
- The oldest version of Docker Compose it works with. The release notes say if that changes.

**Going back to an older version isn't promised.** Export your collections before updating if you may want to.
