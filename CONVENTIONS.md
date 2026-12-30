# How the tools stay consistent

The five services are separate projects, but should feel like one. These are the rules they share. `scripts/test-consistency.sh` checks the ones marked ✓ against the real images, whenever this kit or a version in it changes.

**To add something that two tools could share, use the word that is here already.** If there isn't one, add it here first, then to the tools.

## Every tool

| Rule | |
|---|---|
| `GET /health` needs no key, and has `status` and `version` | ✓ |
| A tool with a model says `model_ready` in `/health`. local-graph has no model, so it doesn't | ✓ |
| With an API key set, everything but `/` and `/health` needs `Authorization: Bearer KEY`. Without it: `401`, `invalid_api_key` | ✓ |
| A host name or website that isn't allowed: `403`, `forbidden` | ✓ |
| An address that doesn't exist: `404`, `not_found` | ✓ |
| A body that isn't JSON: `400`, `invalid_request` | ✓ |
| A request that says it is JSON, but is empty, isn't refused for that | ✓ |
| Errors are `{ "error": "A message for people", "code": "a_fixed_name" }`. An app goes by `code`, so it never changes. The message can | ✓ |
| Under `/v1`, errors have OpenAI's shape instead | ✓ |
| `READ_API_KEY` is a key that can only read. Without `API_KEY`, every request needs it, and nobody can make changes. Anything that would make a change: `403`, `read_only_key`. `SHARED_API_KEY` and `SHARED_READ_API_KEY` are the kit's shared keys: each works as well as the tool's own of the same kind. An empty main key is the same as none, so the shared one still counts. An empty read-only one turns that kind off. Only requests marked as reads are allowed, so a new one is refused until it is marked | ✓ |
| `API_KEY=open` means that no key is needed, and that no other key counts. Nothing else opens a tool that has a shared key. With `BIND_ADDRESS` set to an address that other devices can reach, a tool without any key doesn't start | ✓ |
| `GET /access` says what the key that was sent allows: `read_only` or `read_write` | ✓ |
| Names use `lower_case_with_underscores` | |

## Tools that store things

local-graph and local-search.

| Rule | |
|---|---|
| Things are kept in collections, at `/collections/:name` | ✓ |
| `complete` is `true` only if an answer has everything that matches | ✓ |
| If `complete` is `false`, `stopped_by` says why, such as `limit`. If it is `true`, there is no `stopped_by` | ✓ |
| `complete` is about what was asked. If the question has a limit of its own on how far to look, such as `steps` in local-graph, another field says if there is more beyond it: `more_steps` | ✓ |
| `limit` is the most results to return | ✓ |
| `POST …/list` lists what is stored. `match` is part of an id, name or text, `total` counts every match, and `next` goes in `after` to carry on | ✓ |
| `filter` picks by `labels`. Every label given must match, and in lists, one item in common is enough | ✓ |
| A field it doesn't know is refused: `400`, `invalid_request` | ✓ |
| A collection that doesn't exist: `404`, `unknown_collection` | ✓ |
| `COLLECTION_KEYS` gives apps keys of their own, one on each line: a name, a key, then the collections it can use, such as `recipes:write` or `work-*:read`. `write` includes reading, and `graph/recipes:read` only counts in local-graph. `SHARED_COLLECTION_KEYS` is the kit's shared list, and works beside the tool's own, but not if that is empty. With any app key, the tool is never open without one, even if that app can only use the other tool. From local-graph 0.8 and local-search 0.11, the tool doesn't start with their old names, `APP_KEYS` and `SHARED_APP_KEYS` | ✓ |
| A collection that the app's key doesn't cover: `403`, `collection_not_allowed`, whether or not it exists. A change to one that it can only read: `403`, `read_only_key` | ✓ |
| With an app's key, `GET /collections` lists only what it can read, and `GET /access` adds `collections`. Any other address without a collection in it is refused until it is marked for apps | ✓ |
| `GET /collections/:name/export` and `POST /collections/:name/import` back up and restore. If the collection exists: `409`, `collection_exists`, unless `?mode=merge` or `?mode=replace` | ✓ |

## Tools with models

local-embed, local-speak and local-transcribe.

| Rule | |
|---|---|
| A model it doesn't know: `unknown_model` | ✓ |
| `POST /models/:name/pull` downloads a model | ✓ |
| Each model in `GET /models` has `name`, `size_mb`, `downloaded`, `downloading` and `download_error` | ✓ |

## Known differences

These would break apps that already use the tools, so they wait for a new major version of the tool:

- `GET /models` is a plain list in local-embed. The others answer `{ "default": …, "models": [ … ] }`.
- When a download has already started, local-embed and local-speak answer `409`, and local-transcribe answers `202`.
- When a download starts, `status` is `accepted` in local-embed, and `downloading` in the others.
- The model in memory is `model` in local-embed's `/health`, and `loaded_model` in the others.
- local-embed, local-speak and local-transcribe ignore fields they don't know, instead of refusing them.
