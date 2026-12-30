// Stands in for a language model when scripts/test-docs.sh runs the guides, so that the test is quick
// and always gets the same answers. It checks that the guides' code sends what a model needs.
// Usage: node pretend-model.mjs PORT
import { createServer } from 'node:http';

const LINKS = {
  'note-1': [
    { quote: 'The P9 pump fits the X200 dishwasher.', from: 'P9 pump', type: 'fits', to: 'X200 dishwasher' },
    { quote: 'We buy the P9 pump from Acme.', from: 'P9 pump', type: 'supplied by', to: 'Acme' },
    // Made up, so the guide's code should leave it out.
    { quote: 'We buy the P9 pump from Zenith.', from: 'P9 pump', type: 'supplied by', to: 'Zenith' },
    // Between the wrong kinds of thing.
    { quote: 'The P9 pump fits the X200 dishwasher.', from: 'Acme', type: 'fits', to: 'X200 dishwasher' },
  ],
  'note-2': [
    // Models often shorten a quote. The guide's code should keep the link, with the real sentence.
    { quote: 'Acme Parts Ltd sells the Q1 filter.', from: 'Q1 filter', type: 'supplied by', to: 'Acme Parts Ltd' },
    // The same link, with other names for both things. local-graph refuses repeats, so the guide must give it once.
    { quote: 'Acme Parts Ltd also sells us the Q1 filter.', from: 'The Q1 filter', type: 'supplied by', to: 'Acme' },
    { quote: 'The Q1 filter works in the X200 dishwasher.', from: 'The Q1 filter', type: 'fits', to: 'X200 dishwasher' },
  ],
};

const THINGS = [['P9 pump', 'part'], ['Q1 filter', 'part'], ['X200 dishwasher', 'machine'], ['Acme', 'company'], ['Acme Parts Ltd', 'company'], ['Zenith', 'company']]
  .map(([name, kind]) => ({ name, kind }));

// For the recording in the example app. How it's written down can differ a little each time.
function voiceNotes(heard) {
  const quote = heard.match(/[^.]*waiting for bricks[^.]*\./i)?.[0].trim();
  if (!quote) throw new Error(`The recording is missing: ${heard}`);
  return [
    { quote, from: 'garden wall', type: 'waits for', to: 'bricks' },
    { quote, from: 'the garden wall', type: 'waits for', to: 'the bricks' }, // The same again, in other words.
    // Made up, so the app should leave it out.
    { quote, from: 'garden wall', type: 'waits for', to: 'Zenith' },
  ];
}

function answer({ messages, response_format }) {
  const [rules, asked] = [messages[0].content, messages.at(-1).content];
  if (response_format) {
    const types = response_format.json_schema.schema.properties.links.items.properties.type.enum;
    if (types.includes('waits for')) return JSON.stringify({ things: [], links: voiceNotes(asked) });
    if (!types.includes('fits') || !rules.includes('from part to machine. The part works in the machine')) throw new Error('The types are missing');
    return JSON.stringify({ things: THINGS, links: LINKS[asked.includes('P9') ? 'note-1' : 'note-2'] });
  }
  if (rules.includes('read aloud')) {
    if (!/thursday/i.test(asked)) throw new Error('The recording is missing');
    if (/garden wall waiting/i.test(asked.split('Question:')[1]) && !asked.includes('garden wall waits for bricks')) throw new Error('The link is missing');
    return 'The bricks arrive on Thursday, and cost two hundred pounds.';
  }
  if (!asked.includes('[boiler] The boiler was last serviced in March')) throw new Error('The note is missing');
  return 'It was last serviced in March, and needs a service every year [boiler].';
}

createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try {
    if (request.url !== '/v1/chat/completions') throw new Error(`Unexpected address: ${request.url}`);
    const content = answer(JSON.parse(Buffer.concat(chunks)));
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }));
  } catch (error) {
    response.writeHead(400).end(error.message);
  }
}).listen(Number(process.argv[2]));
