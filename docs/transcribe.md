# Using local-transcribe

Turn recordings into text, on your own computer. Use it for voice input, meeting notes, subtitles or searching recordings.

## Install

In the [local-ai-kit](README.md#1-start-the-services) folder:

<!-- not run by the test -->
```bash
docker compose up -d local-transcribe
```

Or [inside your app](README.md#4-put-it-inside-your-app), include the `transcribe` folder. Its address there is `http://local-transcribe:9876`.

It downloads a 630 MB model the first time, and is ready when this says `"model_ready": true`:

```bash
curl http://localhost:9876/health
```

To try it without code, open [localhost:9876](http://localhost:9876), and drop in a recording or use your microphone.

**If you set [an API key](settings.md#api-key),** send it with every request but `/health`: add `-H 'Authorization: Bearer YOUR_KEY'` to `curl`, or an `authorization` header in code. The samples here leave it out.

## Transcribe a recording

Use any common audio file, such as MP3, WAV or M4A, up to 500 MB. If you don't have one, make one with [local-speak](speak.md):

```bash
curl -f http://localhost:9879/speak -H 'Content-Type: application/json' \
  -d '{ "text": "The meeting is on Thursday at ten. Please bring the budget.", "format": "mp3" }' -o meeting.mp3
```

Then:

```bash
curl -f http://localhost:9876/transcribe -F audio=@meeting.mp3
```

The text is in `transcript`.

## Useful options

Add these to the address:

| Option | What it does |
|---|---|
| `?timestamps=word` | Says when each word was spoken |
| `?language=en` | Refuses a language the model doesn't know, instead of returning nonsense |
| `?model=whisper-medium` | Uses another model, which is downloaded the first time |
| `?stream=true` | Sends progress while it works, for long recordings |
| `?diarize=true` | Says who spoke when. It needs a [one-time setup](#who-said-what) |

```bash
curl -f 'http://localhost:9876/transcribe?timestamps=word' -F audio=@meeting.mp3
```

**For subtitles,** use the address that works like OpenAI's:

```bash
curl -f http://localhost:9876/v1/audio/transcriptions -F file=@meeting.mp3 -F response_format=srt -o meeting.srt
```

## From code

Save this as `transcribe.mjs`:

```js
// transcribe.mjs
import { readFile } from 'node:fs/promises';

const form = new FormData();
form.append('audio', new Blob([await readFile('meeting.mp3')]), 'meeting.mp3');
const response = await fetch('http://localhost:9876/transcribe', { method: 'POST', body: form });
if (!response.ok) throw new Error(`${response.status}: ${await response.text()}`);
const { transcript } = await response.json();
console.log(transcript);
```

```bash
node transcribe.mjs
```

Don't set the `content-type` header yourself: `fetch` does it for a form. For recordings of an hour or more, see [Good to know](#good-to-know).

## With OpenAI's libraries

Install the library with `pip install openai`, in [a virtual environment](https://docs.python.org/3/library/venv.html) if Python asks for one. Then save this as `transcribe.py`:

```python
# transcribe.py
from openai import OpenAI

client = OpenAI(base_url="http://localhost:9876/v1", api_key="unused")
with open("meeting.mp3", "rb") as audio:
    print(client.audio.transcriptions.create(model="whisper-1", file=audio).text)
```

```bash
python3 transcribe.py
```

`whisper-1` means the default model.

## Languages

The default model, Parakeet, knows 25 European languages, and works out which one it hears. **Any other language comes out as nonsense, with no error.** For those, use a Whisper model, which knows 99:

<!-- not run by the test -->
```bash
curl -f 'http://localhost:9876/transcribe?model=whisper-medium&language=ja' -F audio=@meeting.mp3
```

To make it the default, set `TRANSCRIBE_MODEL=whisper-medium` in `.env`. [Compare the models](https://github.com/vinnyvinnyvinny/local-transcribe#models).

## Who said what

This needs a free Hugging Face account, because the speaker models ask you to accept their terms.

1. Accept the terms of [speaker-diarization-3.1](https://huggingface.co/pyannote/speaker-diarization-3.1) and [segmentation-3.0](https://huggingface.co/pyannote/segmentation-3.0).
2. [Make a token](https://huggingface.co/settings/tokens), and put it in `.env` as `HF_TOKEN=...`.
3. Run this in the `local-ai-kit` folder. The download is about 32 MB:

<!-- not run by the test -->
```bash
docker compose up -d local-transcribe
docker compose exec local-transcribe node dist/cli.js diarize-setup
```

Then add `?diarize=true`. If you know how many people speak, add `&num_speakers=2`, which helps.

## Good to know

- **Long recordings take minutes,** and it handles them in turn. Many libraries give up sooner, and `fetch` in Node always does after five minutes. Raise the timeout, use `?stream=true`, or send it as [the example app](voice-notes.md) does.
- **The model is unloaded after each request** to save memory. If you send many, set `TRANSCRIBE_MODEL_TTL=300` in `.env` to keep it for five minutes.
- **It needs up to 2.5 GB of memory** with the default model, and about 2 GB more to tell speakers apart.
- **To search recordings,** store the transcripts in [local-search](search.md).

## More

[Every option and error](https://github.com/vinnyvinnyvinny/local-transcribe#transcription-api) · [Models](https://github.com/vinnyvinnyvinny/local-transcribe#models) · [When something goes wrong](README.md#when-something-goes-wrong)
