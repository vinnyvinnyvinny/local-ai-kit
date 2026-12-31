# Using local-speak

Turn text into speech, on your own computer. Use it to read answers aloud, or to make audio files.

## Install

In the [local-ai-kit](README.md#1-start-the-services) folder:

<!-- not run by the test -->
```bash
docker compose up -d local-speak
```

Or [inside your app](README.md#4-put-it-inside-your-app), include the `speak` folder. Its address there is `http://local-speak:9879`.

It downloads a 65 MB English voice model the first time, and is ready when this says `"model_ready": true`:

```bash
curl http://localhost:9879/health
```

To try the voices without code, open [localhost:9879](http://localhost:9879).

**If you set [an API key](settings.md#api-key),** send it with every request but `/health`: add `-H 'Authorization: Bearer YOUR_KEY'` to `curl`, or an `authorization` header in code. The samples here leave it out.

## Make some speech

```bash
curl -f http://localhost:9879/speak -H 'Content-Type: application/json' \
  -d '{ "text": "Your report is ready.", "format": "mp3" }' -o speech.mp3
```

The answer is the audio itself. These are the main fields:

| Field | Default | |
|---|---|---|
| `text` | required | Up to 10,000 characters |
| `voice` | `edwin` | An `id` from the list below |
| `format` | `wav` | `wav`, `mp3`, `opus` or `pcm` |
| `stream` | `false` | `true` sends audio as it's made, so playing can start sooner. For `mp3` and `pcm` |

To list the 42 voices, with their accents and descriptions:

```bash
curl http://localhost:9879/voices
```

## From code

Save this as `speak.mjs`:

```js
// speak.mjs
import { writeFile } from 'node:fs/promises';

const response = await fetch('http://localhost:9879/speak', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ text: 'Your table is booked for seven.', voice: 'hugh', format: 'mp3' }),
});
if (!response.ok) throw new Error(`${response.status}: ${await response.text()}`);
await writeFile('booking.mp3', Buffer.from(await response.arrayBuffer()));
console.log('Saved booking.mp3');
```

```bash
node speak.mjs
```

**To play it in a web page,** have your server make this request and pass the audio on. Pages on other sites, including your app's, can't call local-speak themselves.

## With OpenAI's libraries

local-speak accepts the same requests as OpenAI's speech API. Install the library with `pip install openai`, in [a virtual environment](https://docs.python.org/3/library/venv.html) if Python asks for one. Then save this as `speak.py`:

```python
# speak.py
from openai import OpenAI

client = OpenAI(base_url="http://localhost:9879/v1", api_key="unused")
with client.audio.speech.with_streaming_response.create(
    model="tts-1", voice="alloy", input="Your report is ready."
) as response:
    response.stream_to_file("report.mp3")
```

```bash
python3 speak.py
```

`tts-1` means the default model. OpenAI's voice names work, but sound different here.

## Other languages

The default model only speaks English. Supertonic speaks 31 languages, and is a 401 MB download. **Its licence limits how it can be used,** so [read what that means](https://github.com/vinnyvinnyvinny/local-speak#models) first.

<!-- not run by the test -->
```bash
curl -X POST http://localhost:9879/models/supertonic-3/pull
```

When `curl http://localhost:9879/models` says it is `downloaded`, name it in the request:

<!-- not run by the test -->
```bash
curl -f http://localhost:9879/speak -H 'Content-Type: application/json' \
  -d '{ "text": "Ihr Bericht ist fertig.", "model": "supertonic-3", "language": "de", "format": "mp3" }' -o bericht.mp3
```

## Good to know

- **It makes one piece of speech at a time.** Others wait their turn, so allow for that in your timeout.
- **The first request after a break is slower,** as the model loads. To keep it in memory, set `SPEAK_MODEL_TTL=-1` in `.env`.
- **Write text the way it should be said.** Remove Markdown, links and code first, or they are read out.
- **It can copy a voice** from a short recording, with the speaker's consent. This is off by default: see [Copying a voice](https://github.com/vinnyvinnyvinny/local-speak#copying-a-voice).

## More

[Every request](https://github.com/vinnyvinnyvinny/local-speak/blob/v1.10.1/API.md) · [Models and languages](https://github.com/vinnyvinnyvinny/local-speak#models) · [When something goes wrong](README.md#when-something-goes-wrong)
