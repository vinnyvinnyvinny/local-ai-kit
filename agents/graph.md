# local-graph: instructions for AI agents

Stores how things are connected, and answers exact questions about it. Every answer says whether it is the complete list. Use it when leaving something out would matter.

- **Address:** `http://localhost:9875`. From a container on the `local-ai-kit` network: `http://local-graph:9875`.
- **Not installed, or an error you can't explain?** Follow [the main page](https://raw.githubusercontent.com/vinnyvinnyvinny/local-ai-kit/main/agents/README.md) first.
- **Ready when** `GET /health` has `"status":"ok"`. It has no model to download.

**It doesn't read text.** Working out the links from a document or a conversation is your job.

## How it is organised

- A **link** joins two things, and is read from `from` to `to`: `dana` `works on` `billing`.
- A **thing** is a person, a machine, a file or anything else, known by an id you choose. A link creates the things it mentions.
- A **type** is the kind of link, such as `works on`. Each collection has a list of the types it allows, so that a spelling mistake can't become a new type.
- A **source** is where links came from, such as a file or a meeting. Sending a source again replaces its links.
- A **collection** is a separate set of links. It is made when you first use it.

Look at what is there before you add to it. `GET /collections/NAME` gives one collection's types and sources, so that you can use the same ones:

```bash
curl -sS http://localhost:9875/collections
```

## Add links

```bash
curl -sS -X PUT http://localhost:9875/collections/agent-links/sources/team-list \
  -H 'Content-Type: application/json' --data-binary @- <<'JSON'
{
  "allow_new_types": true,
  "links": [
    { "from": "dana", "type": "works on", "to": "billing", "since": "2026-03-01" },
    { "from": "lee", "type": "works on", "to": "billing" },
    { "from": "billing", "type": "depends on", "to": "postgres" },
    { "from": "reports", "type": "depends on", "to": "postgres" }
  ]
}
JSON
```

```json
{ "added": 4, "updated": 0, "unchanged": 0, "new_types": ["works on", "depends on"], "removed": 0 }
```

- **This replaces everything the source had before.** Always send its complete list. An empty list is refused unless you add `"allow_empty": true`.
- **Use `allow_new_types` only when you mean to add a type.** Leave it out afterwards, so that mistakes are refused.
- A link can also have `until` (a date), `note` (up to 2,000 characters), and `"both_ways": true` if it reads the same from either end, such as `friend of`.

**To add a few links and keep the rest,** name the source in the request:

```bash
curl -sS -X PUT http://localhost:9875/collections/agent-links/links \
  -H 'Content-Type: application/json' \
  -d '{ "source": "chat", "links": [ { "from": "lee", "type": "works on", "to": "reports" } ] }'
```

```json
{ "added": 1, "updated": 0, "unchanged": 0 }
```

To remove some, send them the same way to `POST /collections/NAME/links/remove`, with `source` inside each link: `{ "links": [ { "source": "chat", "from": "lee", "type": "works on", "to": "reports" } ] }`.

**Choosing ids and types:**

- Use one id for each thing, everywhere: `dana`, not also `Dana` or `dana-reed`. Capitals matter. Look a name up with [find](#from-a-name-to-an-id) before you make a new id.
- Use few types, and always point them the same way. `depends on` is enough: don't add `is needed by` for the other direction, as links can be followed both ways.

## Add names and labels

Optional, but this lets you find things by name, and ask for only one kind:

```bash
curl -sS -X PUT http://localhost:9875/collections/agent-links/things \
  -H 'Content-Type: application/json' --data-binary @- <<'JSON'
{
  "things": [
    { "id": "dana", "name": "Dana Reed", "other_names": ["DR"], "labels": { "kind": "person" } },
    { "id": "lee", "name": "Lee Park", "labels": { "kind": "person" } },
    { "id": "billing", "name": "Billing", "labels": { "kind": "system" } }
  ]
}
JSON
```

```json
{ "things": 3 }
```

Sending a thing again replaces its names and labels, so send all of them.

## Ask questions

Questions take ids, not names.

### From a name to an id

```bash
curl -sS http://localhost:9875/collections/agent-links/find \
  -H 'Content-Type: application/json' -d '{ "name": "dana" }'
```

```json
{
  "complete": true,
  "count": 1,
  "results": [ { "id": "dana", "name": "Dana Reed", "other_names": ["DR"], "labels": { "kind": "person" }, "exact": true } ]
}
```

If several things have the name, ask the person which they mean. To list everything of one kind, send `{ "filter": { "kind": "person" } }` without a name.

### What is connected to this?

Who works on something that depends on Postgres?

```bash
curl -sS http://localhost:9875/collections/agent-links/connected \
  -H 'Content-Type: application/json' --data-binary @- <<'JSON'
{ "from": "postgres", "steps": 2, "follow": { "depends on": "in", "works on": "in" }, "filter": { "kind": "person" } }
JSON
```

```json
{
  "complete": true,
  "more_steps": false,
  "count": 2,
  "results": [
    {
      "id": "dana", "name": "Dana Reed", "labels": { "kind": "person" }, "steps": 2,
      "route": [
        [ { "from": "billing", "type": "depends on", "to": "postgres", "sources": ["team-list"] } ],
        [ { "from": "dana", "type": "works on", "to": "billing", "sources": ["team-list"], "details": [ { "source": "team-list", "since": "2026-03-01" } ] } ]
      ]
    }
  ]
}
```

(The answer also has Lee, left out here.)

- **`follow`** says which types to use, and which way. `out` goes along the link, from `from` to `to`. `in` goes against it. `both` is either. To get from Postgres to Billing, you go against `billing` `depends on` `postgres`, so it is `in`.
- **`steps`** is how many links to go through, from 1 (the default) to 6. **With more than 1, always give `follow`,** or you will reach things that have little to do with the question.
- **`filter`** limits what is returned, not what is passed through.
- **`route`** shows why each result is there. Use it to explain your answer.

### How are these two connected?

```bash
curl -sS http://localhost:9875/collections/agent-links/route \
  -H 'Content-Type: application/json' -d '{ "from": "dana", "to": "reports" }'
```

```json
{
  "complete": true,
  "steps": 3,
  "searched_steps": 3,
  "routes": [
    [
      [ { "from": "dana", "type": "works on", "to": "billing", "sources": ["team-list"], "details": [ { "source": "team-list", "since": "2026-03-01" } ] } ],
      [ { "from": "lee", "type": "works on", "to": "billing", "sources": ["team-list"] } ],
      [ { "from": "lee", "type": "works on", "to": "reports", "sources": ["chat"] } ]
    ]
  ]
}
```

These are the shortest routes, up to 5. If there is none, `steps` is `null` and `routes` is empty. It takes `follow` too.

### What do these have in common?

What is linked directly to all of these:

```bash
curl -sS http://localhost:9875/collections/agent-links/shared \
  -H 'Content-Type: application/json' -d '{ "things": ["dana", "lee"] }'
```

```json
{
  "complete": true,
  "count": 1,
  "results": [
    {
      "id": "billing", "name": "Billing", "labels": { "kind": "system" },
      "links": [
        { "from": "dana", "type": "works on", "to": "billing", "sources": ["team-list"], "details": [ { "source": "team-list", "since": "2026-03-01" } ] },
        { "from": "lee", "type": "works on", "to": "billing", "sources": ["team-list"] }
      ]
    }
  ]
}
```

## Reading the answers

- **Check `complete` before you say "all" or "none".** If it is `false`, `stopped_by` says why. `limit`: raise `limit`, up to 10,000. `work`: there was too much to look through, so use fewer `steps` or a narrower `follow`.
- **`"more_steps": true` means that links lead further than the `steps` you asked for.** `complete` only covers those steps. Before you say "all", ask again with more `steps`, or say how far you looked.
- **"Complete" means every match among the links it was sent.** It can't know what is missing from them. Say "none are recorded", not "there are none".
- **Ended links are left out,** and so are ones that haven't started. Add `"any_date": true` to include them.

## Keep it up to date

- When a source changes, send its complete list again.
- When a source is gone, use `DELETE /collections/NAME/sources/SOURCE`.
- To remove a thing and every link to it, use `DELETE /collections/NAME/things/ID`.
- To save a backup, use `GET /collections/NAME/export`.
- `DELETE /collections/NAME` deletes everything in it. **It can't be undone, so ask first.**

Names in an address must be encoded, so a space becomes `%20`.

## Errors

| Status | `code` | What to do |
|---|---|---|
| `400` | `unknown_type` | The type isn't on the list, and nothing was saved. `GET /collections/NAME/types` shows the list. Correct the spelling, or add `allow_new_types` |
| `400` | `invalid_request` | Fix the request. A field name it doesn't know is refused too |
| `404` | `unknown_thing` | No thing has this id. Use `find` |
| `404` | `unknown_collection`, `unknown_source` | Check the name with `GET /collections` |

[Every request](https://raw.githubusercontent.com/vinnyvinnyvinny/local-graph/v0.9.0/API.md), including renaming and merging types, and restoring a backup.
