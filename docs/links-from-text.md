# Getting links from text

[local-graph](graph.md) stores links, but doesn't read text. If your data is already in a table, or another app, send its links straight there. If it's in sentences, such as notes, emails or reports, a language model can find the links for you. This guide shows how, in JavaScript, in Python, or [in any other language](#in-any-other-language).

**A model misses some links, and gets others wrong.** The code here removes the ones that can't be right, but it can't catch every mistake. And local-graph's `complete` only means that you got every link that was stored, not every link in the text. Where that matters, have a person check.

You need local-graph [running](README.md#1-start-the-services), and [a language model](language-model.md#1-get-a-model).

## 1. Get the code

One file does the work: it writes the instructions, cuts up long text, and checks what comes back. Copy the one for your language into your app. Neither needs any packages.

| | File | Needs |
|---|---|---|
| JavaScript | [links.mjs](../links/links.mjs) | Node 22 or newer |
| Python | [links.py](../links/links.py) | Python 3.9 or newer |

<!-- not run by the test -->
```bash
curl -O https://raw.githubusercontent.com/vinnyvinnyvinny/local-ai-kit/main/links/links.mjs
```

<!-- not run by the test -->
```bash
curl -O https://raw.githubusercontent.com/vinnyvinnyvinny/local-ai-kit/main/links/links.py
```

## 2. Find the links, and store them

Choose a few types of link, from the questions you want to ask. For each, say what kind of thing is at each end, because the model reads this, and links between the wrong kinds are left out. **Kinds shouldn't overlap,** such as "part" and "product", or correct links can be left out too. If an end can be one of several, give a list: `to: ['person', 'company']`.

### In JavaScript

Save this next to `links.mjs`, as `store.mjs`:

```js
// store.mjs
import { findLinks } from './links.mjs';

const GRAPH = 'http://localhost:9875/collections/workshop';
const KEY = process.env.LOCAL_AI_API_KEY;
const TYPES = [
  { type: 'supplied by', from: 'part', to: 'company', description: 'The company sells it to us' },
  { type: 'fits', from: 'part', to: 'machine', description: 'The part works in the machine' },
];
// Your own text. Each needs an id that stays the same.
const TEXTS = {
  'note-1': 'The P9 pump fits the X200 dishwasher. We buy the P9 pump from Acme.',
  'note-2': 'Acme Parts Ltd also sells us the Q1 filter. The Q1 filter works in the X200 dishwasher.',
};
// Other names for the same thing, in small letters.
const SAME = { 'acme parts ltd': 'acme' };

const idOf = (name) => {
  const id = name.toLowerCase().replace(/\s+/g, ' ').trim().replace(/^(the|a|an) /, '');
  return SAME[id] ?? id;
};

async function put(path, body) {
  const response = await fetch(`${GRAPH}/${path}`, { method: 'PUT', headers: { 'content-type': 'application/json', ...(KEY && { authorization: `Bearer ${KEY}` }) }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`local-graph answered ${response.status}: ${await response.text()}`);
}

await put('types', { types: TYPES.map(({ type, from, to, description }) => ({ type, description: `From a ${from} to a ${to}. ${description}` })) });
for (const [source, text] of Object.entries(TEXTS)) {
  const { links, left_out } = await findLinks(text, TYPES);
  for (const { from, type, to, reason } of left_out) console.log(`${source}: left out ${from} > ${type} > ${to} (${reason})`);
  const ready = links.map((link) => ({ ...link, from: idOf(link.from), to: idOf(link.to) })).filter(({ from, to }) => from !== to);
  // Replaces what this text gave before. allow_empty, because a text can stop having any links.
  await put(`sources/${encodeURIComponent(source)}`, { links: ready, allow_empty: true });
  for (const { from, type, to } of ready) console.log(`${source}: ${from} > ${type} > ${to}`);
}
```

```bash
node store.mjs
```

### In Python

Save this next to `links.py`, as `store.py`:

```python
# store.py
import json, os, re, urllib.parse, urllib.request
from links import find_links

GRAPH = "http://localhost:9875/collections/workshop"
KEY = os.environ.get("LOCAL_AI_API_KEY")
TYPES = [
    {"type": "supplied by", "from": "part", "to": "company", "description": "The company sells it to us"},
    {"type": "fits", "from": "part", "to": "machine", "description": "The part works in the machine"},
]
# Your own text. Each needs an id that stays the same.
TEXTS = {
    "note-1": "The P9 pump fits the X200 dishwasher. We buy the P9 pump from Acme.",
    "note-2": "Acme Parts Ltd also sells us the Q1 filter. The Q1 filter works in the X200 dishwasher.",
}
# Other names for the same thing, in small letters.
SAME = {"acme parts ltd": "acme"}

def id_of(name):
    name = re.sub(r"^(the|a|an) ", "", re.sub(r"\s+", " ", name.lower()).strip())
    return SAME.get(name, name)

def put(path, body):
    headers = {"Content-Type": "application/json", **({"Authorization": f"Bearer {KEY}"} if KEY else {})}
    request = urllib.request.Request(f"{GRAPH}/{path}", json.dumps(body).encode(), headers, method="PUT")
    urllib.request.urlopen(request).close()

put("types", {"types": [{"type": t["type"], "description": f"From a {t['from']} to a {t['to']}. {t['description']}"} for t in TYPES]})
for source, text in TEXTS.items():
    found = find_links(text, TYPES)
    for link in found["left_out"]:
        print(f"{source}: left out {link['from']} > {link['type']} > {link['to']} ({link['reason']})")
    ready = [{**link, "from": id_of(link["from"]), "to": id_of(link["to"])} for link in found["links"]]
    ready = [link for link in ready if link["from"] != link["to"]]
    # Replaces what this text gave before. allow_empty, because a text can stop having any links.
    put(f"sources/{urllib.parse.quote(source, safe='')}", {"links": ready, "allow_empty": True})
    for link in ready:
        print(f"{source}: {link['from']} > {link['type']} > {link['to']}")
```

```bash
python3 store.py
```

A good answer has these four links:

```text
note-1: p9 pump > fits > x200 dishwasher
note-1: p9 pump > supplied by > acme
note-2: q1 filter > supplied by > acme
note-2: q1 filter > fits > x200 dishwasher
```

Both use the kit's sample model, unless you set `LLM_URL`, `LLM_MODEL` and `LLM_API_KEY` to [another](language-model.md#use-another-model). With an online one, your text leaves your computer.

If you set [an API key](settings.md#api-key), put it in `LOCAL_AI_API_KEY`. The sample model needs it too, in `LLM_API_KEY`.

## 3. Ask about them

Which machines depend on Acme?

```bash
curl http://localhost:9875/collections/workshop/connected -H 'Content-Type: application/json' \
  -d '{ "from": "acme", "steps": 2, "follow": { "supplied by": "in", "fits": "out" } }'
```

Each link's `note` is the sentence that shows it, and its source is the text, so people can check it. [The guide to local-graph](graph.md#ask-questions) has more questions to ask.

## Before you rely on it

**Test it on your own text.** Take about 20 texts, and write down the links yourself first. Then run the code, and count what it missed and what it got wrong. If there are too many mistakes, try these in order:

1. **A larger model.** This makes the most difference. In our test on 20 short made-up texts, the kit's sample model gave links that were 80% right, and found 64% of what was there. Qwen3.5-9B got 94% and 91%. Expect less on real text. Use the sample to try this out, not for links you rely on.
2. **Clearer types.** Say what each end is, and when the link counts, such as "Has a job there now". Remove types that are easily confused.
3. **An example:** a text like yours, with its answer. The top of `links.mjs` and `links.py` says how to give one. It doesn't always help, so test with it and without it.

**Long texts and slow models**

- Long text is sent in pieces of up to 3,000 characters, about 500 words, because small models read little at once. Each starts with the end of the one before, so that "she" has someone to refer to. With a larger model that can read more, try a larger `pieceSize` (`piece_size` in Python).
- A model without a graphics card can take several minutes for each piece. The code waits as long as it takes. **In your own JavaScript, `fetch` gives up after five minutes.**
- If one piece fails, so does the whole text, and nothing is stored. The links from before stay.

## In any other language

It is one request for each piece of text, to `/chat/completions` at your model's address:

```text
{
  "model": "minicpm5-2b",
  "temperature": 0,
  "messages": [
    { "role": "system", "content": "Find the named things in the text, and the links between them. Answer in JSON.\n\nKinds of thing: part, company, machine\n\nTypes of link:\n- supplied by: from part to company. The company sells it to us\n- fits: from part to machine. The part works in the machine\n\nRules: ..." },
    { "role": "user", "content": "Text:\nThe P9 pump fits the X200 dishwasher. We buy the P9 pump from Acme." }
  ],
  "response_format": { "type": "json_schema", "json_schema": { "name": "links", "strict": true, "schema": { ... } } }
}
```

- Copy the rules, and the schema for the answer, from [links.py](../links/links.py).
- Leave out `temperature` for online models: many refuse it.
- If `finish_reason` is `length`, the answer was cut short. Don't use it.

The model's answer is JSON, as text, in `choices[0].message.content`:

```text
{
  "things": [ { "name": "P9 pump", "kind": "part" }, { "name": "X200 dishwasher", "kind": "machine" } ],
  "links": [ { "quote": "The P9 pump fits the X200 dishwasher.", "from": "P9 pump", "type": "fits", "to": "X200 dishwasher" } ]
}
```

Then check each link. Leave it out if:

1. a word of either name isn't in the text, or the name is only "she", "it" or the like
2. both ends are the same thing
3. a name is in `things`, but not as the kind that the type needs. Keep the link if the name isn't there at all.

**Don't leave out a link because its quote isn't exact.** Models often shorten one, and in our test that check threw away many correct links. Use the sentence most like it instead.

## Keep it right

- **One thing, one id.** If "Acme" and "Acme Parts Ltd" get different ids, answers will miss links. Add other names to `SAME` as you find them. The Things tab at [localhost:9875](http://localhost:9875) lists every id.
- **When a text changes, run it again.** Its old links are replaced. To save time, only send texts that have changed.
- **When a text is gone,** remove its links:

```bash
curl -X DELETE http://localhost:9875/collections/workshop/sources/note-2
```

- **Keep links that people have checked in a source of their own,** such as `checked`. Running this again then doesn't touch them.
