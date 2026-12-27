// Asks a question out loud, writes down what it heard, and finds the note that answers it.
const { LOCAL_AI_API_KEY, SEARCH_URL, SPEAK_URL, TRANSCRIBE_URL } = process.env;

const NOTES = [
  'The spare key is under the blue flowerpot by the back door.',
  'Bins go out on Tuesday evening, and recycling every other week.',
  'The boiler was last serviced in March by a local engineer.',
];
const QUESTION = 'When do I need to put the rubbish out?';
const EXPECTED = NOTES[1];

/** "Healthy" only means a service is running. Its model may still be downloading. */
async function waitForModel(name, url) {
  const deadline = Date.now() + 20 * 60_000;
  for (let waiting = false; ; waiting = true) {
    const { model_ready } = await (await fetch(`${url}/health`)).json();
    if (model_ready) return;
    if (Date.now() > deadline) throw new Error(`${name} has no model after 20 minutes. See its logs.`);
    if (!waiting) console.log(`Waiting for ${name} to download its model...`);
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
}

async function post(url, body, method = 'POST') {
  const json = !(body instanceof FormData);
  const response = await fetch(url, {
    method,
    headers: {
      ...(json && { 'content-type': 'application/json' }),
      ...(LOCAL_AI_API_KEY && { authorization: `Bearer ${LOCAL_AI_API_KEY}` }),
    },
    body: json ? JSON.stringify(body) : body,
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}: ${await response.text()}`);
  return response;
}

await Promise.all([
  waitForModel('local-embed', SEARCH_URL), // local-search says whether local-embed is ready.
  waitForModel('local-speak', SPEAK_URL),
  waitForModel('local-transcribe', TRANSCRIBE_URL),
]);

const speech = await post(`${SPEAK_URL}/v1/audio/speech`, { model: 'tts-1', voice: 'alloy', input: QUESTION });
const audio = await speech.blob();
console.log(`Spoke:  ${QUESTION} (${Math.round(audio.size / 1024)} KB)`);

const form = new FormData();
form.append('file', audio, 'question.mp3');
form.append('model', 'whisper-1');
const { text } = await (await post(`${TRANSCRIBE_URL}/v1/audio/transcriptions`, form)).json();
console.log(`Heard:  ${text}`);

// "wait" answers once the notes can be searched. Notes that haven't changed aren't embedded again.
const documents = NOTES.map((note, i) => ({ id: `note-${i}`, text: note }));
await post(`${SEARCH_URL}/collections/notes/documents`, { documents, wait: true }, 'PUT');
const { results } = await (await post(`${SEARCH_URL}/collections/notes/search`, { query: text, limit: 1 })).json();
const best = results[0]?.chunk;
console.log(`Answer: ${best}`);

if (best !== EXPECTED) {
  console.error(`Expected: ${EXPECTED}`);
  process.exit(1);
}
