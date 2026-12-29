// Reads each PDF and Word file in /files with Xberg, says which pages to check, and sends
// the text to local-search, one document for each page. It removes what is left from older versions of
// a file, and from files that are gone. Then it answers a question, if given one:
//   docker compose run --rm app node /app/read.mjs "How much notice do I have to give?"
import { readFile, readdir } from 'node:fs/promises';
import { problems, read } from './xberg.mjs';

const SEARCH = 'http://local-search:9878/collections/files';
const searchHeaders = { 'Content-Type': 'application/json', ...(process.env.SEARCH_API_KEY && { Authorization: `Bearer ${process.env.SEARCH_API_KEY}` }) };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function search(method, path, body) {
  const response = await fetch(SEARCH + path, { method, headers: searchHeaders, body: body && JSON.stringify(body) });
  if (!response.ok && response.status !== 404) throw new Error(`local-search answered ${response.status}: ${await response.text()}`);
  return response;
}

/** Everything stored, or only what came from one file. */
async function stored(file) {
  const found = [];
  let after;
  do {
    const response = await search('POST', '/documents/list', { limit: 1000, after, ...(file && { filter: { file } }) });
    if (response.status === 404) return []; // Nothing has been stored yet.
    const { documents, next } = await response.json();
    found.push(...documents);
    after = next;
  } while (after);
  return found;
}

async function remove(documents) {
  for (const { id } of documents) await search('DELETE', `/documents/${encodeURIComponent(id)}`);
}

const names = (await readdir('/files')).filter((name) => /\.(pdf|docx)$/i.test(name)).sort();
// With no files at all, nothing is removed, in case the folder is only missing.
if (!names.length) console.log('Put some PDFs or Word files in pdf/example/files first.');

for (const name of names) {
  try {
    const bytes = await readFile(`/files/${name}`);
    const started = Date.now();
    const result = await read(name, bytes, { rescan: process.env.RESCAN !== '0' });
    const isPdf = name.toLowerCase().endsWith('.pdf');
    // Word files have no fixed pages, so each is one document.
    const pieces = isPdf ? result.pages.map((page) => ({ id: `${name}#${page.page_number}`, text: page.content, labels: { file: name, page: page.page_number } })) : [{ id: name, text: result.content, labels: { file: name } }];
    const documents = pieces.filter(({ text }) => text.trim());
    for (let i = 0; i < documents.length; i += 100) {
      await search('PUT', '/documents', { documents: documents.slice(i, i + 100) });
    }
    // Only now that the file has been read. If that fails, its old pages stay.
    const ids = new Set(documents.map(({ id }) => id));
    await remove((await stored(name)).filter(({ id }) => !ids.has(id)));
    console.log(`${name}: ${isPdf ? `${result.pages.length} pages` : 'read'}, ${Math.round((Date.now() - started) / 1000)} seconds`);
    for (const { message } of problems(name, bytes, result)) console.log(`  Check: ${message}`);
  } catch (error) {
    console.log(`${name}: NOT READ. ${error.message}`);
  }
}

if (names.length) {
  const gone = (await stored()).filter(({ labels }) => labels?.file && !names.includes(labels.file));
  await remove(gone);
  for (const name of new Set(gone.map(({ labels }) => labels.file))) console.log(`${name}: no longer in the folder, so its text was removed`);
}

const question = process.argv[2];
if (question) {
  console.log('\nWaiting for local-search to finish. On a small laptop, allow a second or two for each page.');
  for (;;) {
    const answer = await fetch(`${SEARCH}/search`, { method: 'POST', headers: searchHeaders, body: JSON.stringify({ query: question, limit: 3 }) });
    const body = await answer.json();
    if (answer.status === 503 || body.stopped_by === 'waiting') { await sleep(2000); continue; }
    if (!answer.ok) throw new Error(body.error);
    console.log(`\n${question}`);
    for (const { labels, chunk } of body.results) console.log(`\n${labels.file}${labels.page ? `, page ${labels.page}` : ''}:\n${chunk}`);
    break;
  }
}
