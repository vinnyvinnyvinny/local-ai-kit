# Using local-graph

Store how things are connected, then ask exact questions: which machines depend on this supplier? How are these two people linked? Every answer says whether it is the full list.

Use it when a missing item matters. To find text about a subject, use [local-search](search.md).

## Install

In the [local-ai-kit](README.md#1-start-the-services) folder:

<!-- not run by the test -->
```bash
docker compose up -d local-graph
```

Or [inside your app](README.md#4-put-it-inside-your-app), include the `graph` folder. Its address there is `http://local-graph:9875`.

It has no model to download, so it's ready in seconds:

```bash
curl http://localhost:9875/health
```

To try it without code, open [localhost:9875](http://localhost:9875).

**If you set [an API key](settings.md#api-key),** send it with every request but `/health`: add `-H 'Authorization: Bearer YOUR_KEY'` to `curl`, or an `authorization` header in code. The samples here leave it out.

## The idea

- A **link** joins two things, and has a type: `pump-P9` `fits` `dishwasher-X200`. You choose the ids and the types.
- A **source** is where links came from, such as a file. Sending a source again replaces its links, so your data can't drift.
- A **collection** is a separate set of links, made when you first use it.

## Add links

First say which types to allow. A link with any other type is refused, so a spelling mistake can't become a new type.

```bash
curl -X PUT http://localhost:9875/collections/shop/types -H 'Content-Type: application/json' -d '{
  "types": [ { "type": "fits", "description": "A part works in a machine" }, { "type": "supplied by" } ]
}'
```

Then send the links from one source:

```bash
curl -X PUT http://localhost:9875/collections/shop/sources/stock-list -H 'Content-Type: application/json' -d '{
  "links": [
    { "from": "pump-P9", "type": "fits", "to": "dishwasher-X200" },
    { "from": "pump-P9", "type": "supplied by", "to": "acme" },
    { "from": "pump-Q1", "type": "fits", "to": "dishwasher-X200" }
  ]
}'
```

You don't need to add the things themselves: a link creates them.

## Ask questions

**What is connected to this?** Which machines use parts from Acme:

```bash
curl http://localhost:9875/collections/shop/connected -H 'Content-Type: application/json' \
  -d '{ "from": "acme", "steps": 2, "follow": { "supplied by": "in", "fits": "out" } }'
```

`follow` says which links to use, and which way:

- `pump-P9` is `supplied by` `acme`, so going from Acme back to the pump is `in`, against the link's direction.
- `pump-P9` `fits` `dishwasher-X200`, so going from the pump to the machine is `out`, along it.

The answer includes the pump, one step away, and the dishwasher, two steps away. Each has the `route` to it, which shows why it's there.

**How are these two connected?**

```bash
curl http://localhost:9875/collections/shop/route -H 'Content-Type: application/json' \
  -d '{ "from": "acme", "to": "pump-Q1" }'
```

**What do these have in common?**

```bash
curl http://localhost:9875/collections/shop/shared -H 'Content-Type: application/json' \
  -d '{ "things": ["pump-P9", "pump-Q1"], "follow": { "fits": "out" } }'
```

**Always check `complete`.** `true` means this is every match among the links you sent. `false` means it stopped early, and `stopped_by` says why. local-search works the same way.

**If you want everything, check `more_steps` too.** An answer only covers the `steps` you asked for, and the default is one. `more_steps` is `true` if links lead further than that. Then ask again with more, up to 6.

## Names and labels

Ids are for your app. To let people search by name, or to filter by kind, describe the things:

```bash
curl -X PUT http://localhost:9875/collections/shop/things -H 'Content-Type: application/json' -d '{
  "things": [
    { "id": "acme", "name": "Acme Parts Ltd", "other_names": ["Acme"], "labels": { "kind": "supplier" } },
    { "id": "dishwasher-X200", "name": "Dishwasher X200", "labels": { "kind": "machine" } }
  ]
}'
```

Then find an id from a name:

```bash
curl http://localhost:9875/collections/shop/find -H 'Content-Type: application/json' -d '{ "name": "acme" }'
```

Adding `"filter": { "kind": "machine" }` to a question returns only machines, and still passes through the parts.

## From code

Save this as `graph.mjs`:

```js
// graph.mjs
const SHOP = 'http://localhost:9875/collections/shop';

async function send(method, path, body) {
  const response = await fetch(SHOP + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${response.status}: ${await response.text()}`);
  return response.json();
}

const answer = await send('POST', '/connected', {
  from: 'acme',
  steps: 2,
  follow: { 'supplied by': 'in', fits: 'out' },
  filter: { kind: 'machine' },
});
if (answer.more_steps) console.log('Links lead further than these steps.');
console.log(answer.complete ? 'All the machines that depend on Acme:' : 'Some of them:');
for (const { id, name } of answer.results) console.log(`- ${name ?? id}`);
```

```bash
node graph.mjs
```

## Keep it up to date

When a source changes, send its **whole** list again with `PUT /collections/shop/sources/stock-list`. Links that are no longer in it are removed, and other sources aren't touched. If anything is wrong with the request, nothing changes.

To add a few links without sending the rest, use `PUT /collections/shop/links`, and say which source they belong to.

**To back up a collection:**

```bash
curl -f http://localhost:9875/collections/shop/export -o shop.jsonl
```

To load it on another computer, or replace what is there:

```bash
curl -f 'http://localhost:9875/collections/shop/import?mode=replace' \
  -H 'Content-Type: application/x-ndjson' --data-binary @shop.jsonl
```

## Good to know

- **It doesn't read text.** Your app, or a language model it uses, has to turn text into links: [here is how](links-from-text.md).
- **Links can have dates,** `since` and `until`. Ended ones are left out unless you add `"any_date": true`.
- **When going several steps, say what to `follow`.** Otherwise answers reach things that are only loosely related.
- **Collections don't keep people apart.** Anyone who can reach the service can read everything in it.

## More

[Every request](https://github.com/vinnyvinnyvinny/local-graph/blob/v0.9.0/API.md) · [Settings](https://github.com/vinnyvinnyvinny/local-graph#settings) · [Using it with local-search](https://github.com/vinnyvinnyvinny/local-graph#together-with-the-rest-of-local-ai-kit) · [When something goes wrong](README.md#when-something-goes-wrong)
