// Asks a question out loud, writes down what it heard, and finds the note that answers it.
const { EMBED_URL, SPEAK_URL, TRANSCRIBE_URL } = process.env;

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

async function post(url, body) {
  const json = !(body instanceof FormData);
  const response = await fetch(url, {
    method: 'POST',
    headers: json ? { 'content-type': 'application/json' } : {},
    body: json ? JSON.stringify(body) : body,
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}: ${await response.text()}`);
  return response;
}

async function embed(input, task) {
  const response = await post(`${EMBED_URL}/v1/embeddings`, { model: 'nomic-embed-text-v1.5', input, task });
  return (await response.json()).data.map(item => item.embedding);
}

// Embeddings have length 1, so this is their cosine similarity.
const similarity = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);

await Promise.all([
  waitForModel('local-embed', EMBED_URL),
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

const [question] = await embed(text, 'search_query');
const notes = await embed(NOTES, 'search_document');
const scores = notes.map(note => similarity(question, note));
const best = NOTES[scores.indexOf(Math.max(...scores))];
console.log(`Answer: ${best}`);

if (best !== EXPECTED) {
  console.error(`Expected: ${EXPECTED}`);
  process.exit(1);
}
