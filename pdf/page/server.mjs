// The page for trying Xberg in a browser. It passes files to Xberg, and keeps nothing. It also passes
// on requests from apps outside Docker, which can't reach Xberg's own network.
import { readFileSync } from 'node:fs';
import { createServer, request as ask } from 'node:http';
import { paragraphs, problems, read } from '/xberg.mjs';

const PAGE = readFileSync(new URL('page.html', import.meta.url));
const MAX_MB = 200;

async function receive(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_MB * 1024 * 1024) throw new Error(`This page takes files up to ${MAX_MB} MB.`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Reads a file, and sends the page a line of JSON whenever something changes. */
async function handle(request, response, query) {
  const name = (query.get('name') ?? '').slice(0, 255);
  if (!/\.(pdf|docx)$/i.test(name)) throw new Error('Choose a .pdf or .docx file.');
  const language = query.get('language') ?? 'eng';
  if (!/^[a-z_]{3,8}$/.test(language)) throw new Error('No such language.');
  const bytes = await receive(request);
  if (!bytes.length) throw new Error('That file is empty.');

  response.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
  const stopped = new AbortController();
  response.on('close', () => stopped.abort());
  const send = (event) => response.write(`${JSON.stringify(event)}\n`);
  const started = performance.now();
  try {
    const result = await read(name, bytes, { rescan: query.get('rescan') !== '0', language, signal: stopped.signal, onPass: send });
    const isPdf = /\.pdf$/i.test(name);
    send({
      done: true,
      seconds: (performance.now() - started) / 1000,
      problems: problems(name, bytes, result),
      // Word files have no fixed pages, so all their text is one piece.
      pages: isPdf
        ? result.pages.map((page) => ({ page: page.page_number, text: page.content.trim(), scan: Boolean(page.ocr_confidence), blank: page.is_blank === true }))
        : [{ page: null, text: result.content.trim(), scan: false, blank: false }],
      paragraphs: paragraphs(result).map((piece) => (isPdf ? piece : { ...piece, page: null })),
    });
  } catch (error) {
    if (!stopped.signal.aborted) send({ error: error.message });
  }
  response.end();
}

/** Passes a request to Xberg as it is, and its answer back. Xberg checks the key. */
function passOn(request, response) {
  const { host, ...headers } = request.headers;
  const onward = ask(`http://xberg:8000${request.url}`, { method: request.method, headers }, (answer) => {
    response.writeHead(answer.statusCode, answer.headers);
    answer.pipe(response);
  });
  onward.on('error', () => {
    if (response.headersSent) response.destroy();
    else response.writeHead(502, { 'content-type': 'text/plain' }).end("Can't reach Xberg. It may still be starting.");
  });
  response.on('close', () => onward.destroy());
  request.pipe(onward);
}

const server = createServer(async (request, response) => {
  const reply = (status, type, body) => response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' }).end(body);
  try {
    // Stops other websites from using this page's address, or from sending it requests.
    const local = (url) => { try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname); } catch { return false; } };
    if (!local(`http://${request.headers.host}`) || (request.headers.origin && !local(request.headers.origin))) {
      return reply(403, 'text/plain', 'Open this page at http://localhost');
    }
    const { pathname, searchParams } = new URL(request.url, 'http://localhost');
    const route = `${request.method} ${pathname}`;
    if (route === 'GET /') return reply(200, 'text/html; charset=utf-8', PAGE);
    if (route === 'GET /status') {
      const health = await fetch('http://xberg:8000/health', { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).catch(() => null);
      return reply(200, 'application/json', JSON.stringify({ ready: health?.status === 'healthy', version: health?.version }));
    }
    if (route === 'POST /read') return await handle(request, response, searchParams);
    if (/^(POST \/extract(-async)?|GET \/jobs\/[\w-]+)$/.test(route)) return passOn(request, response);
    reply(404, 'text/plain', 'Not found');
  } catch (error) {
    if (!response.headersSent) reply(400, 'text/plain', error.message);
    else response.end();
  }
});
server.listen(9873, () => console.log('Open http://localhost:9873'));
