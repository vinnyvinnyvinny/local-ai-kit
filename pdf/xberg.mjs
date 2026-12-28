// Reads PDFs and Word files with Xberg 1.5.5. Copy this into your app. It needs Node 22 or newer,
// and nothing else. The test page and the example both use it.
const XBERG = process.env.XBERG_URL || 'http://xberg:8000';
const key = { Authorization: `Bearer ${process.env.XBERG_API_TOKEN}` };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const SETTINGS = {
  output_format: 'markdown',
  escape_markdown: false, // No backslashes before dots and dashes.
  use_cache: false, // Don't keep a copy of the text.
  pages: { extract_pages: true },
  include_document_structure: true, // Only needed for paragraphs(), below.
  ocr: { backend: 'tesseract', language: 'eng', auto_rotate: true }, // Turns sideways pages.
  extraction_timeout_secs: 7200,
};

async function call(path, options) {
  let response;
  try {
    response = await fetch(XBERG + path, { ...options, headers: key });
  } catch {
    throw new Error("Can't reach Xberg. It may still be starting.");
  }
  if (!response.ok) throw new Error(`Xberg answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

/** Asks Xberg for one reading. Long files take minutes, so this starts a job and asks until it's done. */
async function extract(name, bytes, settings, signal) {
  const form = new FormData();
  form.append('files', new Blob([bytes]), name);
  form.append('config', JSON.stringify(settings));
  const { job_id } = await call('/extract-async', { method: 'POST', body: form });
  for (;;) {
    signal?.throwIfAborted();
    const job = await call(`/jobs/${job_id}`);
    if (job.state === 'failed') throw new Error(`Xberg couldn't read it: ${typeof job.error === 'string' ? job.error : JSON.stringify(job.error)}`);
    if (job.state === 'completed') {
      const [problem] = job.result.errors ?? [];
      if (problem) throw new Error(`Xberg couldn't read it: ${problem.message}`);
      return job.result.results[0];
    }
    await sleep(500);
  }
}

/**
 * Reads one file. Scans often contain hidden text from older software, which can be garbled, and
 * Xberg trusts it. So this reads those pages again from the picture. That is much slower: pass
 * rescan: false if your scans are good. Don't use Xberg's own `scanned_pages` strategy for this:
 * in 1.5.5 it returns many pages twice, once from the hidden text and once from the picture.
 *
 * @param language Tesseract's codes, such as 'eng', or 'eng+fra' for both
 * @param onPass called before each reading, with its settings and the pages it reads again
 */
export async function read(name, bytes, { rescan = true, language = 'eng', onPass, signal } = {}) {
  const settings = { ...SETTINGS, ocr: { ...SETTINGS.ocr, language } };
  onPass?.({ pass: 1, settings });
  const first = await extract(name, bytes, settings, signal);
  const alreadyRead = new Set((first.pages ?? []).filter((page) => page.ocr_confidence).map((page) => page.page_number));
  const again = (first.metadata.format?.scanned_pages ?? []).filter((page) => !alreadyRead.has(page));
  if (!again.length || !rescan) return first;
  const second = { ...settings, force_ocr_pages: [...again, ...alreadyRead].sort((a, b) => a - b) };
  onPass?.({ pass: 2, settings: second, pages: second.force_ocr_pages.length, of: first.pages.length });
  return extract(name, bytes, second, signal);
}

const list = (pages) => `${pages.length === 1 ? 'page' : 'pages'} ${pages.join(', ')}`;

/**
 * What a person should check, as { message, pages }. Xberg's quality score isn't used: it can be 1.0
 * when pages are missing.
 */
export function problems(name, bytes, result) {
  const found = [];
  if (name.toLowerCase().endsWith('.pdf') && !Buffer.from(bytes).subarray(-1024).includes('%%EOF')) {
    found.push({ message: 'The end of the file is missing, so pages may be too.', pages: [] });
  }
  const empty = (result.pages ?? []).filter((page) => !page.content.trim() && !page.is_blank).map((page) => page.page_number);
  if (empty.length) found.push({ message: `No text on ${list(empty)}. Look at the original: it may be a picture, blank paper or something that couldn't be read.`, pages: empty });
  const poor = (result.processing_warnings ?? []).map(({ message }) => Number(message.match(/^Page (\d+) produced suspected OCR/)?.[1])).filter(Boolean);
  const pages = [...new Set(poor)].filter((page) => !empty.includes(page)).sort((a, b) => a - b);
  if (pages.length) found.push({ message: `Hard to read, so there may be mistakes: ${list(pages)}.`, pages });
  return found;
}

/** The same text by paragraph, for apps that want smaller pieces than a page. Tables are left out. */
export function paragraphs(result) {
  return (result.document?.nodes ?? [])
    .filter(({ content }) => ['paragraph', 'list_item', 'heading'].includes(content.node_type))
    .map(({ content, page }) => ({ page, kind: content.node_type, text: content.text }));
}
