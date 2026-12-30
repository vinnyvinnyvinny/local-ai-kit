# local-speak: instructions for AI agents

Turns text into spoken audio. Use it to answer aloud, or to make audio files.

- **Address:** `http://localhost:9879`. From a container on the `local-ai-kit` network: `http://local-speak:9879`.
- **Not installed, or an error you can't explain?** Follow [the main page](https://raw.githubusercontent.com/vinnyvinnyvinny/local-ai-kit/main/agents/README.md) first.
- **Ready when** `GET /health` has `"model_ready":true`. The first time, that is after a 65 MB download.

## Make some speech

The answer is the audio itself, so save it to a file. Use `-f`, or an error message is saved as if it were audio:

```bash
curl -sS -f http://localhost:9879/speak -H 'Content-Type: application/json' \
  --data-binary @- -o report.mp3 <<'JSON'
{ "text": "Your report is ready. There are three things to check.", "format": "mp3" }
JSON
```

If it fails, run it again without `-f` and `-o` to see the message.

| Field | Default | |
|---|---|---|
| `text` | required | Up to 10,000 characters |
| `voice` | `edwin` | An `id` from [the voices](#voices) |
| `format` | `wav` | `mp3`, `wav`, `opus` or `pcm`. `mp3` plays almost anywhere |
| `model` | `phonon-31m` | See [Other languages](#other-languages) |
| `language` | `en` | For models that speak several |
| `stream` | `false` | `true` sends audio as it is made. Only for `mp3` and `pcm` |

**Then give the person the file, or play it.** It doesn't play by itself. On a Mac, `afplay report.mp3` plays it. On Linux, try `ffplay -nodisp -autoexit report.mp3`, if ffmpeg is installed. In a container or on a server you can't play sound, so give them the file.

## Write for the ear

It reads out exactly what you send. Before you send it:

- Remove Markdown, links, code, tables and emoji.
- Write it as you would say it: "about twenty percent", not "~20%".
- Keep it short. A person can't skim audio. Say the main point first, and leave the details in writing.

## Long text

About 10,000 characters fit in one request. Split longer text between paragraphs, and make a file for each part. It does one request at a time, and a long one can take minutes, so run it in the background if your commands have a time limit. `GET /status` says whether it is busy.

## Voices

```bash
curl -sS 'http://localhost:9879/voices?model=phonon-31m'
```

```json
{
  "voices": [
    { "id": "zoey", "name": "Zoey", "languages": ["en"], "locale": "en-US", "gender": "female", "description": "Playful, upbeat and Gen Z energy voice with a standard American accent. Perfect for engaging conversations!", "model": "phonon-31m", "default": false, "default_for": [], "added": false }
  ],
  "stored": []
}
```

There are 42, so the answer is long. Some that suit most things: `edwin` and `hugh` (British, male), `imogen` (British, female), `harper` and `hadley` (American, female), `miles` (American, male). Use the same one every time, unless the person asks for another.

## Other languages

The default model only speaks English. `supertonic-3` speaks 31 languages, and is a 401 MB download. **Its licence limits how it can be used.** Show the person [what that means](https://github.com/vinnyvinnyvinny/local-speak#models), and only download it if they agree:

<!-- not run by the test -->
```bash
curl -sS -X POST http://localhost:9879/models/supertonic-3/pull
```

Wait until it is `"downloaded": true` in `GET /models`, which also lists its `languages`. Then name both the model and the language:

<!-- not run by the test -->
```bash
curl -sS -f http://localhost:9879/speak -H 'Content-Type: application/json' \
  -d '{ "text": "Ihr Bericht ist fertig.", "model": "supertonic-3", "language": "de", "format": "mp3" }' -o bericht.mp3
```

## Copying a voice

It can speak in a voice copied from a recording, but this is off by default. **Only do this if the person asks for it, and the speaker has agreed.** The request has to say which: `consent` is `mine` for the person's own voice, or `permission` if someone else has explicitly agreed. Ask, and never fill it in by yourself. [How it works](https://github.com/vinnyvinnyvinny/local-speak#copying-a-voice).

## Errors

| Status | `code` | What to do |
|---|---|---|
| `400` | `missing_text`, `nothing_to_say` | Send some words in `text` |
| `400` | `text_too_long` | Split it |
| `400` | `unknown_voice`, `unknown_model` | Use an id from `GET /voices`, or a name from `GET /models` |
| `400` | `unsupported_language` | See [Other languages](#other-languages) |
| `500` | `speech_failed` | Try once more. If it fails again, tell the person |
| `503` | `model_not_downloaded` | It may still be downloading. `GET /models` shows `downloading` and `download_error` |

[Every request](https://raw.githubusercontent.com/vinnyvinnyvinny/local-speak/v1.10.0/API.md), including using it with OpenAI's libraries: set their base URL to `http://localhost:9879/v1`.
