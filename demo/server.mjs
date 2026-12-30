// Answers a question from your notes, one step at a time, and tells the page about each step.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const { LLM_MODEL, LLM_URL } = process.env;
// The kit's own key is only for the kit's own model.
const LLM_API_KEY = process.env.LLM_API_KEY || (new URL(LLM_URL).host === 'llm:8080' ? process.env.KIT_LLM_API_KEY : '');
const EMBED = 'http://local-embed:9877';
const GRAPH = 'http://local-graph:9875';
const SEARCH = 'http://local-search:9878';
const SPEAK = 'http://local-speak:9879';
const TRANSCRIBE = 'http://local-transcribe:9876';

// Each tool can have a key of its own, or none.
const keyOf = tool => process.env[`${tool}_API_KEY`] || process.env[`${tool}_READ_API_KEY`];
const KEYS = { [EMBED]: keyOf('EMBED'), [GRAPH]: keyOf('GRAPH'), [SEARCH]: keyOf('SEARCH'), [SPEAK]: keyOf('SPEAK'), [TRANSCRIBE]: keyOf('TRANSCRIBE') };
const keyHeader = key => (key ? { authorization: `Bearer ${key}` } : {});

// The demo shares local-search and local-graph with everything else that uses them, so what it stores
// has a name nobody else would choose. Loading data replaces it.
const COLLECTION = 'local-ai-kit-demo';

const PAGE = readFileSync(new URL('page.html', import.meta.url));
const SAMPLE = readFileSync(new URL('sample.json', import.meta.url));

const SYSTEM = `You answer questions using only the notes and facts you are given.
Answer in one to three short sentences, in plain spoken English. No lists, headings or symbols, because the answer is read aloud.
Include every name, time and step the answer needs, and leave out notes that are about something else. If neither the notes nor the facts help with the question, say that you don't know. Never guess.`;

/** A problem the person using the page can do something about. */
class Problem extends Error {}

async function call(url, body, { method = 'POST', key = KEYS[new URL(url).origin], signal } = {}) {
  const json = body !== undefined && !(body instanceof FormData);
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: { ...(json && { 'content-type': 'application/json' }), ...keyHeader(key) },
      body: json ? JSON.stringify(body) : body,
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Problem(`Can't reach ${new URL(url).host}. It may still be starting.`);
  }
  if (!response.ok) {
    const text = await response.text();
    let message = text;
    try {
      const { error } = JSON.parse(text);
      message = error?.message ?? error ?? text;
    } catch {}
    throw new Problem(`${new URL(url).host} answered ${response.status}: ${String(message).slice(0, 300)}`);
  }
  return response;
}

// ── Loading the notes and links ───────────────────────────────────────────────

function readData({ notes, links }) {
  const lines = value => String(value ?? '').split('\n').map(line => line.trim()).filter(Boolean);
  const documents = lines(notes).map((text, i) => ({ id: `note-${i + 1}`, text }));
  const parsed = lines(links).map((line, i) => {
    const parts = line.split('>').map(part => part.trim());
    if (parts.length !== 3 || parts.some(part => !part)) {
      throw new Problem(`Link ${i + 1} should look like "eggs > used in > pancakes", not "${line.slice(0, 80)}"`);
    }
    return { from: parts[0], type: parts[1], to: parts[2] };
  });
  if (!documents.length || !parsed.length) throw new Problem('Add at least one note and one link.');
  if (documents.length > 200 || parsed.length > 1000) throw new Problem('This page takes up to 200 notes and 1,000 links.');
  return { documents, links: parsed };
}

/** Deletes one of the demo's own collections, so that nothing is left from the data before. */
async function empty(url) {
  const response = await fetch(url, { method: 'DELETE', headers: keyHeader(KEYS[new URL(url).origin]) })
    .catch(() => { throw new Problem(`Can't reach ${new URL(url).host}. It may still be starting.`); });
  if (!response.ok && response.status !== 404) throw new Problem(`${new URL(url).host} answered ${response.status}`);
}

async function load({ documents, links }, step) {
  await step('store-notes', `PUT ${SEARCH}/collections/${COLLECTION}/documents`, { documents, wait: true }, async body => {
    await empty(`${SEARCH}/collections/${COLLECTION}`);
    const { searchable } = await (await call(`${SEARCH}/collections/${COLLECTION}/documents`, body, { method: 'PUT' })).json();
    return { notes: documents.length, searchable };
  });
  await step('store-links', `PUT ${GRAPH}/collections/${COLLECTION}/sources/page`, { links, allow_new_types: true }, async body => {
    await empty(`${GRAPH}/collections/${COLLECTION}`);
    await call(`${GRAPH}/collections/${COLLECTION}/sources/page`, body, { method: 'PUT' });
    // A label on every thing makes it possible to list them all: see thingsNamedIn.
    const names = [...new Set(links.flatMap(link => [link.from, link.to]))];
    await call(`${GRAPH}/collections/${COLLECTION}/things`, { things: names.map(id => ({ id, labels: { page: true } })) }, { method: 'PUT' });
    return { links: links.length, things: names.length };
  });
}

// ── Answering a question ──────────────────────────────────────────────────────

/** Finds the names of things in some text. Longer names first, so "carrot cake" isn't also "cake". */
function namesIn(text, names) {
  const found = [];
  let rest = text.toLowerCase();
  for (const name of [...names].sort((a, b) => b.length - a.length)) {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${RegExp.escape(name.toLowerCase())}s?(?![\\p{L}\\p{N}])`, 'gu');
    if (!pattern.test(rest)) continue;
    found.push(name);
    rest = rest.replace(pattern, ' ');
  }
  return found;
}

const list = names => [...names].sort((a, b) => a.localeCompare(b)).join(', ');

/** What depends on a thing, and what it depends on, following the arrows one way at a time. */
async function connections(from, signal) {
  const { types } = await (await call(`${GRAPH}/collections/${COLLECTION}`, undefined, { method: 'GET', signal })).json();
  const question = way => ({ from, steps: 3, follow: Object.fromEntries(types.map(({ type }) => [type, way])) });
  const ask = async body => (await call(`${GRAPH}/collections/${COLLECTION}/connected`, body, { signal })).json();
  const [after, before] = await Promise.all([ask(question('out')), ask(question('in'))]);
  const facts = [];
  const direct = {};
  for (const { steps, route } of after.results) {
    if (steps === 1) for (const link of route[0]) (direct[link.type] ??= []).push(link.to);
  }
  for (const [type, names] of Object.entries(direct)) facts.push(`${from} ${type}: ${list(names)}`);
  const further = after.results.filter(({ steps }) => steps > 1).map(({ id }) => id);
  if (further.length) facts.push(`These depend on ${from}: ${list(further)}`);
  if (before.results.length) facts.push(`${from} depends on: ${list(before.results.map(({ id }) => id))}`);
  return {
    facts,
    request: question('out'),
    complete: after.complete && before.complete,
    links: [...after.results, ...before.results].flatMap(({ route }) => route.flat()).map(({ from, type, to }) => ({ from, type, to })),
  };
}

async function answer({ question, audio, sayIt }, step, send, signal) {
  if (sayIt) {
    const body = { model: 'tts-1', voice: 'coral', input: question };
    ({ audio } = await step('ask-aloud', `POST ${SPEAK}/v1/audio/speech`, body, async () => {
      const speech = Buffer.from(await (await call(`${SPEAK}/v1/audio/speech`, body, { signal })).arrayBuffer());
      return { audio: speech, sound: speech.toString('base64') };
    }));
  }

  if (audio) {
    ({ text: question } = await step('transcribe', `POST ${TRANSCRIBE}/v1/audio/transcriptions`, { model: 'whisper-1', file: `your recording, ${Math.ceil(audio.length / 1024)} KB` }, async () => {
      const form = new FormData();
      form.append('file', new Blob([audio]), 'question.webm');
      form.append('model', 'whisper-1');
      const { text } = await (await call(`${TRANSCRIBE}/v1/audio/transcriptions`, form, { signal })).json();
      if (!text?.trim()) throw new Problem("I didn't hear any words. Try again, closer to the microphone.");
      return { text: text.trim() };
    }));
  } else {
    send({ step: 'transcribe', state: 'skipped' });
  }

  // local-search does this by itself. It is repeated here only so that the page can show it.
  await step('embed', `POST ${EMBED}/embed`, { text: question, task: 'search_query' }, async body => {
    const result = await (await call(`${EMBED}/embed`, body, { signal })).json();
    const [numbers] = result.embeddings;
    return { size: numbers.length, numbers: numbers.slice(0, 48) };
  });

  const { results } = await step('search', `POST ${SEARCH}/collections/${COLLECTION}/search`, { query: question, limit: 3 }, async body => {
    const { results } = await (await call(`${SEARCH}/collections/${COLLECTION}/search`, body, { signal })).json();
    // A small model repeats notes that have nothing to do with the question, so leave those out.
    return { results: results.map(result => ({ ...result, used: result.score >= results[0].score - 0.1 })) };
  });
  if (!results.length) throw new Problem('There are no notes to search. Load the sample data first.');

  const { facts } = await step('graph', `POST ${GRAPH}/collections/${COLLECTION}/connected`, undefined, async () => {
    const things = await (await call(`${GRAPH}/collections/${COLLECTION}/find`, { filter: { page: true } }, { signal })).json();
    const names = things.results.map(({ id }) => id);
    // Start from what the question names. If it names nothing, start from what the best note names.
    let start = namesIn(question, names);
    const from = start.length ? 'question' : 'note';
    if (!start.length) start = namesIn(results[0].chunk, names);
    const found = await Promise.all(start.slice(0, 3).map(name => connections(name, signal)));
    return {
      start: start.slice(0, 3),
      from,
      facts: [...new Set(found.flatMap(({ facts }) => facts))],
      links: found.flatMap(({ links }) => links),
      complete: found.every(({ complete }) => complete),
      body: found[0]?.request, // The first of them, for the page to show.
    };
  });

  const prompt = `Notes:\n${results.filter(({ used }) => used).map(({ chunk }) => `- ${chunk}`).join('\n')}\n\nFacts:\n${facts.map(fact => `- ${fact}`).join('\n') || '- None'}\n\nQuestion: ${question}`;
  const request = {
    model: LLM_MODEL,
    messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }],
    ...(LLM_URL.startsWith('http:') && { temperature: 0 }), // For steadier answers. Many online models refuse it.
    max_tokens: 200,
    stream: true,
  };
  const { text } = await step('llm', `POST ${LLM_URL}/chat/completions`, request, async () => {
    const response = await call(`${LLM_URL}/chat/completions`, request, { key: LLM_API_KEY, signal });
    let text = '';
    let waiting = '';
    const decoder = new TextDecoder();
    for await (const bytes of response.body) {
      waiting += decoder.decode(bytes, { stream: true });
      const lines = waiting.split('\n');
      waiting = lines.pop();
      for (const line of lines) {
        const data = line.startsWith('data:') ? line.slice(5).trim() : '';
        if (!data || data === '[DONE]') continue;
        const piece = JSON.parse(data).choices?.[0]?.delta?.content;
        if (!piece) continue;
        text += piece;
        send({ step: 'llm', state: 'writing', piece });
      }
    }
    if (!text.trim()) throw new Problem('The language model gave no answer.');
    return { text: text.trim() };
  });

  const speech = { model: 'tts-1', voice: 'alloy', input: text };
  await step('speak', `POST ${SPEAK}/v1/audio/speech`, speech, async () => {
    const sound = Buffer.from(await (await call(`${SPEAK}/v1/audio/speech`, speech, { signal })).arrayBuffer());
    return { sound: sound.toString('base64') };
  });
}

// ── What is ready ─────────────────────────────────────────────────────────────

async function status() {
  const check = async (url, ready) => {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3000), headers: LLM_API_KEY && url.startsWith(LLM_URL) ? { authorization: `Bearer ${LLM_API_KEY}` } : {} });
      return ready(response, await response.json().catch(() => ({}))) ? 'ready' : 'waiting';
    } catch (error) {
      // A container that isn't there has no address.
      return ['ENOTFOUND', 'EAI_AGAIN'].includes(error.cause?.code) ? 'missing' : 'waiting';
    }
  };
  const model = (_, body) => body.model_ready === true;
  const [embed, graph, search, speak, transcribe, llm] = await Promise.all([
    check(`${EMBED}/health`, model),
    check(`${GRAPH}/health`, response => response.ok),
    check(`${SEARCH}/health`, model),
    check(`${SPEAK}/health`, model),
    check(`${TRANSCRIBE}/health`, model),
    check(`${LLM_URL}/models`, response => response.ok),
  ]);
  return { embed, graph, search, speak, transcribe, llm, model: LLM_MODEL };
}

// ── The web server ────────────────────────────────────────────────────────────

async function read(request, limit = 25 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new Problem('That is too large for this page.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Runs some steps, and sends the page a line of JSON whenever one starts, ends or fails. */
async function stream(response, work) {
  response.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
  const stopped = new AbortController();
  response.on('close', () => stopped.abort());
  const send = event => response.write(`${JSON.stringify(event)}\n`);
  let current;
  const step = async (name, request, body, run) => {
    current = name;
    send({ step: name, state: 'running', request, body });
    const started = performance.now();
    const result = await run(body);
    const { audio, ...shown } = result; // The page gets sound as base64 instead.
    send({ step: name, state: 'done', ms: Math.round(performance.now() - started), ...shown });
    return result;
  };
  try {
    await work(step, send, stopped.signal);
    send({ finished: true });
  } catch (error) {
    if (!stopped.signal.aborted) {
      if (!(error instanceof Problem)) console.error(error);
      send({ step: current, state: 'failed', error: error instanceof Problem ? error.message : 'Something went wrong. To see more, run: docker compose logs demo' });
    }
  }
  response.end();
}

const server = createServer(async (request, response) => {
  const reply = (status, type, body) => response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' }).end(body);
  try {
    // Stops other websites from using this page's address, or from sending it requests.
    const local = url => { try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname); } catch { return false; } };
    if (!local(`http://${request.headers.host}`) || (request.headers.origin && !local(request.headers.origin))) {
      return reply(403, 'text/plain', 'Open this page at http://localhost');
    }
    const route = `${request.method} ${request.url}`;
    if (route === 'GET /') return reply(200, 'text/html; charset=utf-8', PAGE);
    if (route === 'GET /sample') return reply(200, 'application/json', SAMPLE);
    if (route === 'GET /status') return reply(200, 'application/json', JSON.stringify(await status()));
    if (route === 'POST /load') {
      const data = readData(JSON.parse(await read(request)));
      return await stream(response, step => load(data, step));
    }
    if (route === 'POST /delete') {
      await Promise.all([empty(`${SEARCH}/collections/${COLLECTION}`), empty(`${GRAPH}/collections/${COLLECTION}`)]);
      return reply(200, 'application/json', '{}');
    }
    if (route === 'POST /ask') {
      const body = await read(request);
      const input = request.headers['content-type']?.startsWith('application/json') ? JSON.parse(body) : { audio: body };
      if (!input.audio && !String(input.question ?? '').trim()) return reply(400, 'text/plain', 'Ask a question first.');
      if (!input.audio) input.question = String(input.question).trim().slice(0, 500);
      return await stream(response, (step, send, signal) => answer(input, step, send, signal));
    }
    reply(404, 'text/plain', 'Not found');
  } catch (error) {
    if (!(error instanceof Problem) && !(error instanceof SyntaxError)) console.error(error);
    if (!response.headersSent) reply(400, 'text/plain', error.message);
    else response.end();
  }
});
server.listen(9870, () => console.log('Open http://localhost:9870'));
