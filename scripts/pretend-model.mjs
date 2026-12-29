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
  ],
  'note-2': [
    { quote: 'Acme Parts Ltd also sells us the Q1 filter.', from: 'Q1 filter', type: 'supplied by', to: 'Acme Parts Ltd' },
    { quote: 'The Q1 filter works in the X200 dishwasher.', from: 'The Q1 filter', type: 'fits', to: 'X200 dishwasher' },
  ],
};

function answer({ messages, response_format }) {
  const [rules, asked] = [messages[0].content, messages.at(-1).content];
  if (response_format) {
    const types = response_format.json_schema.schema.properties.links.items.properties.type.enum;
    if (!types.includes('fits') || !rules.includes('a machine it works in')) throw new Error('The types are missing');
    return JSON.stringify({ links: LINKS[asked.includes('P9') ? 'note-1' : 'note-2'] });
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
}).listen(Number(process.argv[2]), '127.0.0.1');
