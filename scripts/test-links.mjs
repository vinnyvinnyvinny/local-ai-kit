// Checks links/links.mjs and links/links.py against a pretend model: both must send the same requests,
// give the same links, and leave out the same ones. Needs Python 3.9. Usage: node scripts/test-links.mjs
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { findLinks, pieces } from '../links/links.mjs';

const folder = join(import.meta.dirname, '../links');
const PYTHON = `
import json, sys
sys.dont_write_bytecode = True
sys.path.insert(0, ${JSON.stringify(folder)})
from links import find_links, pieces
job = json.loads(sys.argv[1])
try:
    same = job.pop("same", None)
    rename = {"rename": lambda name: same.get(name, name)} if same else {}
    print(json.dumps(pieces(*job["pieces"]) if "pieces" in job else find_links(*job["args"], **job["options"], **rename)))
except RuntimeError as error:
    print(json.dumps({"error": str(error)}))
`;
const python = async (job) => JSON.parse((await promisify(execFile)('python3', ['-c', PYTHON, JSON.stringify(job)])).stdout);

let requests = [];
let reply;
const server = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks));
  requests.push({ body, key: request.headers.authorization, path: request.url });
  const { status = 200, content, finish_reason = 'stop' } = reply(body.messages.at(-1).content);
  response.writeHead(status).end(status === 200 ? JSON.stringify({ choices: [{ finish_reason, message: { content } }] }) : 'No such model');
}).listen(0, '127.0.0.1');
await new Promise((done) => server.on('listening', done));
const url = `http://127.0.0.1:${server.address().port}/v1`;

/** Runs both, and checks that they do the same. */
async function both(text, types, answer, { pieceSize = 3000, example, key = '', same } = {}) {
  reply = typeof answer === 'function' ? answer : () => ({ content: JSON.stringify(answer) });
  requests = [];
  const js = await findLinks(text, types, { url, model: 'm', key, pieceSize, example, rename: same && ((name) => same[name] ?? name) }).catch((error) => ({ error: error.message }));
  const sent = requests;
  requests = [];
  const py = await python({ args: [text, types], same, options: { url, model: 'm', key, piece_size: pieceSize, example } });
  assert.deepEqual(requests, sent);
  if (js.error) assert.equal(py.error?.replace('piece_size', 'pieceSize').slice(0, 45), js.error.slice(0, 45));
  else assert.deepEqual(py, js);
  return { ...js, sent };
}

const TYPES = [
  { type: 'works for', from: 'person', to: 'company', description: 'Has a job there now' },
  { type: 'married to', from: 'person', to: 'person', both_ways: true },
];
const TEXT = 'Ana and Raj Bell are married. Ana, who used to be at Mintco,\nnow works for Foxley Ltd. Zoë runs the café.';
const link = (from, type, to, quote = 'Ana and Raj Bell are married.') => ({ quote, from, type, to });

const result = await both(TEXT, TYPES, {
  things: [{ name: 'Ana Bell', kind: 'person' }, { name: 'Raj Bell', kind: 'person' }, { name: 'Foxley Ltd', kind: 'company' }, { name: 'Mintco', kind: 'company' }],
  links: [
    link('Ana Bell', 'married to', 'Raj Bell'),
    link('Raj Bell', 'married to', 'Ana Bell'), // The same link, the other way round.
    link('Ana Bell', 'works for', 'Foxley Ltd', 'Ana ... works for Foxley Ltd'), // A shortened quote.
    link('Zoë', 'works for', 'café', 'Zoë runs the café'), // No kinds were given for these.
    link('Ana Bell', 'works for', 'Zenith'),
    link('she', 'works for', 'Foxley Ltd'),
    link('who', 'works for', 'Foxley Ltd'),
    link('Mintco', 'works for', 'Foxley Ltd'),
    link('Mintco', 'married to', 'mintco'),
    link('Ana Bell', 'owns', 'Mintco'),
    link('...', 'works for', 'Mintco'),
  ],
}, { key: 'secret' });
assert.deepEqual(result.links, [
  { from: 'Ana Bell', type: 'married to', to: 'Raj Bell', both_ways: true, note: 'Ana and Raj Bell are married.' },
  { from: 'Ana Bell', type: 'works for', to: 'Foxley Ltd', note: 'now works for Foxley Ltd.' },
  { from: 'Zoë', type: 'works for', to: 'café', note: 'Zoë runs the café' },
]);
assert.deepEqual(result.left_out.map(({ from, reason }) => `${from}: ${reason}`), ['Ana Bell: not_in_text', 'she: not_in_text', 'who: not_in_text', 'Mintco: wrong_kind', 'Mintco: same_thing', 'Ana Bell: unknown_type', '...: not_in_text']);
assert.equal(result.sent[0].key, 'Bearer secret');
assert.equal(result.sent[0].path, '/v1/chat/completions');
assert.equal(result.sent[0].body.temperature, 0);

// An end can be one of several kinds.
const either = [{ type: 'waits for', from: 'person', to: ['person', 'company'] }];
const several = await both(TEXT, either, { things: [{ name: 'Ana Bell', kind: 'person' }, { name: 'Raj Bell', kind: 'person' }, { name: 'Mintco', kind: 'company' }], links: [link('Ana Bell', 'waits for', 'Raj Bell'), link('Raj Bell', 'waits for', 'Mintco'), link('Mintco', 'waits for', 'Ana Bell')] });
assert.deepEqual([several.links.length, several.left_out.length], [2, 1]);
assert.match(several.sent[0].body.messages[0].content, /Kinds of thing: person, company\n\nTypes of link:\n- waits for: from person to person or company\.\n/);

// Two names for one thing give one link, and a thing is never linked to itself: local-graph refuses both.
const renamed = await both(TEXT, TYPES, { things: [], links: [
  link('Ana', 'works for', 'Foxley Ltd'), link('Ana Bell', 'works for', 'Foxley'), link('Ana Bell', 'married to', 'Raj Bell'),
  link('Raj', 'married to', 'Ana'), link('Ana', 'married to', 'Ana Bell'), link('Ana', 'works for', 'Zenith'),
] }, { same: { Ana: 'ana', 'Ana Bell': 'ana', Raj: 'raj', 'Raj Bell': 'raj', Foxley: 'foxley', 'Foxley Ltd': 'foxley' } });
assert.deepEqual(renamed.links.map(({ from, type, to }) => [from, type, to]), [['ana', 'works for', 'foxley'], ['ana', 'married to', 'raj']]);
assert.deepEqual(renamed.left_out, [{ from: 'Ana', type: 'married to', to: 'Ana Bell', reason: 'same_thing' }, { from: 'Ana', type: 'works for', to: 'Zenith', reason: 'not_in_text' }]);

// An example goes before the text.
const example = { text: 'Li works for Tarn.', things: [{ name: 'Li', kind: 'person' }], links: [link('Li', 'works for', 'Tarn', 'Li works for Tarn.')] };
assert.equal((await both(TEXT, TYPES, { things: [], links: [] }, { example })).sent[0].body.messages.length, 4);

// Long text goes in pieces, and what is found twice is given once.
const long = Array.from({ length: 30 }, (_, i) => `Paragraph ${i} is about Ana Bell. She works for Foxley Ltd.`).join('\n\n');
const parts = await both(long, TYPES, { things: [], links: [link('Ana Bell', 'works for', 'Foxley Ltd', 'She works for Foxley Ltd.')] }, { pieceSize: 300 });
assert.ok(parts.sent.length > 5);
assert.equal(parts.links.length, 1);

for (const text of [long, TEXT, '', '  \n\n ', 'a'.repeat(1000), `One.\n \nTwo. ${'Three four. '.repeat(60)}\n\n\nFive`, 'No full stops here at all '.repeat(40)]) {
  for (const size of [50, 300, 3000]) {
    const cut = pieces(text, size);
    assert.deepEqual(await python({ pieces: [text, size] }), cut);
    assert.ok(cut.every((piece) => piece.length <= size), 'A piece is too long');
    const squashed = cut.join('').replace(/\s+/g, '');
    for (const word of new Set(text.split(/\s+/).filter((each) => each.length <= size))) assert.ok(squashed.includes(word), `Lost: ${word}`);
  }
}

for (const [answer, message] of [
  [{ status: 404 }, /answered 404: No such model/],
  [{ content: '{"things": [', finish_reason: 'length' }, /ran out of room/],
  [{ content: 'Sorry, no.' }, /isn't in the right shape: Sorry/],
  [{ content: null }, /isn't in the right shape/],
]) assert.match((await both(TEXT, TYPES, () => answer)).error, message);

server.close();
assert.match((await both(TEXT, TYPES, {})).error, /Can't reach the model at http/);
console.log('All tests passed');
