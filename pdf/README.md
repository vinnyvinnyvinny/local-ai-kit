# The document reader: text from PDFs and Word files

local-search takes plain text. To ask questions about PDFs or Word files (`.docx`), something has to read them first. This guide uses [Xberg](https://github.com/xberg-io/xberg), a free tool (MIT licence) that runs on your own computer and doesn't need a graphics card.

**Xberg isn't part of local-ai-kit.** It is made by others and changes quickly, so this uses a fixed version, 1.5.5, tested on 23 public documents. The steps for scans were tested on whole files of 121 and 450 pages.

## Try it in your browser

In the folder with [the kit's](../README.md#install) `compose.yaml`:

```bash
docker compose up -d xberg-page
```

Then open [http://localhost:9873](http://localhost:9873), and choose a PDF or Word file. The page shows the text by page or paragraph, which pages to check, and what was sent to Xberg. Only this computer can open it, and it keeps nothing.

The first time, it downloads Xberg (228 MB) and a small model that finds sideways pages (6.8 MB). To turn it off, and delete that model:

```bash
docker compose rm -sf xberg xberg-model xberg-page
docker volume rm local-ai-kit_xberg-models
```

**What does the work:** Xberg opens the files, and finds the text, tables and pages. [Tesseract](https://github.com/tesseract-ocr/tesseract), which comes with it, reads scans. The model for sideways pages is from [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR). local-ai-kit adds the settings, a second reading of scans, and the checks for missing text, all in [xberg.mjs](xberg.mjs).

## Try it with local-search

This needs a copy of the kit's repository:

```bash
git clone https://github.com/vinnyvinnyvinny/local-ai-kit.git
cd local-ai-kit/pdf/example
```

Put some PDFs or Word files in [example/files](example/files), then:

```bash
docker compose run --rm app node /app/read.mjs "How much notice do I have to give?"
```

It reads each file, says which pages to check, stores the text in local-search, and shows the best three matches for your question:

```
lease.pdf: 12 pages, 9 seconds
  Check: No text on page 12. Look at the original: it may be a picture, blank paper or something that couldn't be read.
```

The first time, it downloads Xberg (228 MB), a small model that finds sideways pages (6.8 MB), and local-search with its own model. The files themselves never leave your computer: Xberg runs on a Docker network with no internet connection.

To remove it all, including the stored text:

```bash
docker compose down -v
```

## Use it in your app

Include it next to the services you use, and copy [xberg.mjs](xberg.mjs), which does the reading and the checks. [read.mjs](example/read.mjs) shows how to use it:

```yaml
include:
  - ./pdf/compose.yaml
  - ./search/compose.yaml

services:
  app:
    build: .
    environment:
      - SEARCH_API_KEY=${SEARCH_API_KEY-${LOCAL_AI_API_KEY:-}}
      - XBERG_API_TOKEN=${LOCAL_AI_API_KEY:-only-reachable-inside-docker}
    networks: [default, xberg] # xberg reaches Xberg, default reaches everything else.
    depends_on:
      xberg: { condition: service_healthy }
      local-search: { condition: service_healthy }
```

`search` brings `embed` with it, so copy both folders along with `pdf`. Or include them from GitHub, which needs Git on the computer. You still need your own copy of `xberg.mjs`:

```yaml
include:
  - https://github.com/vinnyvinnyvinny/local-ai-kit.git#v0.19.1:pdf
  - https://github.com/vinnyvinnyvinny/local-ai-kit.git#v0.19.1:search
```

## Share it between apps

If you [run the kit on its own](../docs/README.md#1-start-the-services), one setting in its `.env` starts Xberg with the other services, after `docker compose up -d`:

```bash
COMPOSE_PROFILES=documents
```

**Apps outside Docker** use the page's address, which passes their requests on to Xberg. Only this computer can connect. With [xberg.mjs](xberg.mjs), set:

```bash
XBERG_URL=http://localhost:9873
XBERG_API_TOKEN=only-reachable-inside-docker
```

If you set `LOCAL_AI_API_KEY` for the kit, use that key as `XBERG_API_TOKEN` instead.

**Apps in another Compose project** join Xberg's network, and use `http://xberg:8000` with the same key:

```yaml
services:
  app:
    build: .
    networks: [default, local-ai-kit-xberg]

networks:
  local-ai-kit-xberg:
    external: true
```

**To turn it off,** run this, then delete the line from `.env`:

```bash
docker compose rm -sf xberg xberg-model xberg-page
```

## How it works

Your app sends a file to `http://xberg:8000/extract-async`, then asks `/jobs/JOB_ID` until it's done. Results are kept for five minutes after that. `/extract` answers in one go, but only suits short files.

**Xberg's website describes version 2,** where the addresses start with `/v2`. They don't work here. See the [guide for 1.5.5](https://github.com/xberg-io/xberg/blob/v1.5.5/docs-site/src/content/docs/guides/api-server.mdx) instead.

## The settings that matter

| Setting | Why |
|---|---|
| `ocr` | Without it, a scanned page inside a normal PDF is left out, with no warning |
| `force_ocr_pages` | Reads the listed pages afresh, from the picture. See [Scans](#scans) |
| `ocr.auto_rotate` | Reads sideways pages. Without it, they come back empty. It needs the 6.8 MB model, and **does nothing without it, with no warning in the result** |
| `ocr.language` | `eng` by default. For others, use codes such as `fra` or `deu`. This version of Xberg has 11 languages |
| `pages.extract_pages` | Keeps pages apart, so your app can say "page 7" |
| `use_cache: false` | Stops Xberg keeping a copy of the text |

## Scans

Scans often contain hidden text from older software. It can be badly garbled, and Xberg trusts it. So `read()` reads each file twice:

1. A normal reading. Xberg also lists the pages that look like scans, in `metadata.format.scanned_pages`.
2. If any of those relied on hidden text, a second reading with `force_ocr_pages` set to the scanned pages.

On a 450-page report from 1986, the second reading found about 5% more real words, and no page lost any noticeable amount. On a cleaner 121-page scan it made almost no difference, and took 2 minutes instead of 2 seconds. **If your scans are good, skip it:** use `rescan: false`, untick the box on the page, or set `RESCAN=0` for the example.

**Don't use Xberg's own `ocr_strategy: scanned_pages` for this.** In 1.5.5 it returned at least 146 of those 450 pages twice, once from the hidden text and once from the picture.

## Check what came back

**Ignore `quality_score`.** It was 1.0 for files with whole pages missing, and 0.0 for one that was read well. `problems()` in [xberg.mjs](xberg.mjs) looks for these instead:

| Sign | What it means |
|---|---|
| No `%%EOF` near the end of a PDF | The file was cut short, and pages may be missing. Xberg doesn't say so |
| A page with no text that isn't marked blank | A picture, blank paper, or a page it couldn't read. Someone has to look |
| A "suspected OCR recognition noise" warning | The scan was hard to read, so expect mistakes |

**It can't catch everything.** No warning doesn't mean the text is right. In particular, a PDF can look normal but contain the wrong hidden letters, and so come back as gibberish. Xberg noticed this in the one real file that had it, but missed it in short made-up ones.

## Cutting up the text

| By | How | Reliable? |
|---|---|---|
| **Page** | `result.pages` | Yes, for PDFs. Word files have no fixed pages, so the example stores each as one document |
| **Paragraph** | `paragraphs()` in [xberg.mjs](xberg.mjs). It leaves out tables | Mostly. A paragraph that runs onto the next page comes back as two. **Xberg sometimes takes a few short lines in a scan for a table,** and those are then left out too. Pages keep them |
| **Section** | Group by the headings in `result.document` | No. In one long PDF it found 504 of 734 numbered headings, and in one Word file it took nearly every paragraph for a heading |

The example stores one document for each page. local-search then splits anything longer than 1,000 characters itself, so you rarely need smaller pieces. To change that, see [its chunk settings](https://github.com/vinnyvinnyvinny/local-search/blob/v0.12.0/API.md#put-collectionsname).

**When files change,** run the example again. It reads every file afresh, then removes:

- pages that a file no longer has, once the new version has been read. If a file can't be read, its old pages stay.
- everything from files that are no longer in the folder. If the folder has no PDFs or Word files at all, it removes nothing, in case the folder is only missing.

Do the same in your own app, or old text will turn up in answers. The example finds the old pages by their `file` label. It doesn't watch the folder, so run it whenever you like, or on a schedule.

## Speed and memory

On a two-core laptop processor from 2019:

| File | Time |
|---|---|
| Ordinary PDF, 585 pages | 14 seconds |
| Ordinary PDF, 1,336 pages | 2 minutes |
| Scan with hidden text, 121 pages | 2 minutes, or 2 seconds without the second reading |
| Scan with hidden text, 450 pages | 11 minutes, or 1.5 minutes without |

These are for reading only. Making the text searchable takes local-embed another second or two for each 1,000 characters.

Xberg used up to 1.6 GB of memory in these tests. Its limit is 4 GB, which `XBERG_MEMORY_LIMIT` changes. The largest file it accepts is 500 MB, set in [compose.yaml](compose.yaml).

## Not tested

Bank statements, phone photos of documents, handwriting, and languages other than English and French. Password-protected files are reported, not opened.
