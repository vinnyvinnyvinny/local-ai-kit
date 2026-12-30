#!/usr/bin/env bash
# Runs the commands and code in docs/ and agents/ against the services, so the guides can't go out of
# date unnoticed. Code whose first line is a comment with a file name is saved under that name. Commands
# after "<!-- not run by the test -->" are skipped. It uses containers and storage of its own, which
# it removes afterwards. It downloads about 970 MB of models, the document reader (235 MB), and
# OpenAI's Python library.
# Usage: scripts/test-docs.sh
set -euo pipefail
cd "$(dirname "$0")/.."

kit_id="local-ai-kit-docs-test-$$"
export EMBED_PORT=19877 GRAPH_PORT=19875 SEARCH_PORT=19878 SPEAK_PORT=19879 TRANSCRIBE_PORT=19876 PDF_PAGE_PORT=19873
export COMPOSE_PROFILES=documents
work=$(mktemp -d)
kit() { LOCAL_AI_NETWORK="$kit_id" docker compose -p "$kit_id" -f compose.yaml "$@"; }
app() { docker compose -p "$kit_id-app" -f "$work/README/compose.yaml" "$@"; }
trap 'code=$?; [ $code = 0 ] || docker logs "$kit_id-model" 2>&1 | tail -20; docker rm -f "$kit_id-model" >/dev/null 2>&1 || true; [ $code = 0 ] || kit logs --tail 20; [ ! -f "$work/README/compose.yaml" ] || app down -v -t 5; kit down -v -t 5; rm -rf "$work"; exit $code' EXIT

kit up -d
# Python runs in a container, so that nothing needs installing here.
mkdir "$work/bin" "$work/python"
in_python="docker run --rm --network host --user $(id -u):$(id -g) -v $work:$work -e PYTHONPATH=$work/python -e LLM_URL=http://localhost:19871/v1 python:3.13-slim"
$in_python pip install -q --no-cache-dir --target "$work/python" openai
cat >"$work/bin/python3" <<END
#!/bin/sh
exec $in_python sh -c 'cd "\$0" && exec python3 "\$@"' "\$PWD" "\$@"
END
chmod +x "$work/bin/python3"
export PATH="$work/bin:$PATH"

echo "== Waiting for the models"
for port in "$EMBED_PORT" "$SEARCH_PORT" "$SPEAK_PORT" "$TRANSCRIBE_PORT"; do
  for _ in $(seq 300); do
    curl -fsS "http://localhost:$port/health" 2>/dev/null | grep -q '"model_ready":true' && continue 2
    sleep 2
  done
  echo "No model on port $port"; exit 1
done

for _ in $(seq 100); do
  curl -fsS "http://localhost:$PDF_PAGE_PORT/status" 2>/dev/null | grep -q '"ready":true' && break
  sleep 3
done

# The guides that need a language model get a pretend one.
export LLM_URL=http://localhost:19871/v1
# In a container, so that both this computer and the one with Python can reach it.
docker run -d --rm --name "$kit_id-model" -p 127.0.0.1:19871:19871 -v "$PWD/scripts/pretend-model.mjs:/model.mjs:ro" node:24-bookworm-slim node /model.mjs 19871 >/dev/null

for guide in docs/*.md agents/*.md; do
  name=$(basename "$guide" .md)
  [[ $guide != agents/* ]] || name="agents-$name"
  mkdir "$work/$name"
  # The code that these guides say to download.
  case "$name" in links-from-text|voice-notes) cp links/links.mjs links/links.py "$work/$name";; esac
  [ "$guide" != agents/documents.md ] || cp pdf/test/sample.pdf "$work/$name/lease.pdf"
  node scripts/docs-blocks.mjs "$guide" "$work/$name"
  echo "== $guide"
  # curl -f, so that a request the service refuses counts as a failure.
  (cd "$work/$name" && curl() { command curl -fsS "$@"; } && export -f curl && COMPOSE_PROJECT_NAME="$kit_id-app" bash -euo pipefail -x commands.sh) >"$work/$name.log" 2>&1 ||
    { cat "$work/$name.log"; echo "A command in $guide failed"; exit 1; }
done

echo "== All the tools fit in one app"
(cd "$work/your-app" && mkdir -p build && docker compose config -q && docker compose -f compose.yaml -f ports.yaml config -q)
[ "$(cd "$work/your-app" && docker compose config --services | sort | xargs)" = "app local-embed local-graph local-search local-speak local-transcribe xberg xberg-model" ]

echo "== The versions in the guides are the kit's"
for tool in embed graph search speak transcribe; do
  version=$(sed -n "s|.*image: ghcr.io/vinnyvinnyvinny/local-$tool:||p" "$tool/compose.yaml")
  grep -q "local-$tool ${version%.*}[ ,.]" agents/README.md || { echo "agents/README.md doesn't describe local-$tool ${version%.*}"; exit 1; }
  if grep -rnE "local-$tool/blob/[^/]+/API.md" --include=*.md docs pdf | grep -v "/blob/v$version/"; then echo "These link to another version than $version"; exit 1; fi
done

# One version of the kit everywhere, for the folders to include and the code to download.
[ "$(grep -rhoE '(local-ai-kit\.git#v|local-ai-kit/v)[0-9.]+[0-9]' --include=*.md docs pdf agents | grep -oE '[0-9.]+$' | sort -u | wc -l)" = 1 ] || { echo "The guides name different versions of the kit"; exit 1; }

echo "== The answers are what the guides say"
check() { grep -qi -- "$2" "$work/$1.log" || { cat "$work/$1.log"; echo "$1.md didn't give: $2"; exit 1; }; }
check README '^Bins go out on Tuesday evening'
check search 'visitors: Visitors sign in at reception'
check search '"id":"leave"'
check graph '^- Dishwasher X200'
check language-model '^It was last serviced in March'
check language-model '^It was given: boiler'
# Once for JavaScript, and once for Python.
twice() { [ "$(grep -ciE -- "$2" "$work/$1.log")" = 2 ] || { cat "$work/$1.log"; echo "$1.md didn't give this twice: $2"; exit 1; }; }
twice links-from-text '^note-1: left out P9 pump > supplied by > Zenith \(not_in_text\)'
twice links-from-text '^note-1: left out Acme > fits > X200 dishwasher \(wrong_kind\)'
twice links-from-text '^note-1: p9 pump > supplied by > acme'
twice links-from-text '^note-2: q1 filter > fits > x200 dishwasher'
twice links-from-text '^note-2: q1 filter > supplied by > acme' # Once each, though the model says it under two names.
check links-from-text '"id":"x200 dishwasher"'
check links-from-text 'Acme Parts Ltd also sells us the Q1 filter'
check voice-notes '^? garden wall > waits for > bricks'
check voice-notes '^Stored 1 links from monday.mp3'
check voice-notes '^Answer: The bricks arrive on Thursday'
check voice-notes '^It was given: monday.mp3#1'
check voice-notes '^It was given: .*garden wall waits for bricks'
[ "$(wc -c <"$work/voice-notes/answer.mp3")" -gt 1000 ]
check your-app '^Saved backup-20[0-9-]*/search-handbook.jsonl'
check your-app '^Saved backup-20[0-9-]*/graph-workshop.jsonl'
check your-app '^Saved backup-20[0-9-]*/voices.json'
check speak 'Saved booking.mp3'
check embed '^Bins go out on Tuesday evening'
check embed '^768'
[ "$(grep -ciE '^(\{"transcript":")?the meeting is on thursday' "$work/transcribe.log")" -ge 3 ] || { cat "$work/transcribe.log"; echo "transcribe.md didn't hear the sentence"; exit 1; }
grep -qi thursday "$work/transcribe/meeting.srt"
[ "$(wc -c <"$work/speak/report.mp3")" -gt 1000 ]
# Most answers in agents/ are checked in full, by check-answer.mjs. These are the others.
check agents-README '^ready'
check agents-embed '^0.*Bins go out on Tuesday evening'
check agents-documents '^CHECK: No text on page 5'
check agents-documents '"id":"lease.pdf#3"'
check agents-documents '^Removed 0 old pages'
check agents-documents '^Removed 4 old pages'
grep -q '450 pounds' "$work/agents-documents/lease.txt"
grep -qi thursday "$work/agents-transcribe/meeting.srt"
[ "$(wc -c <"$work/agents-speak/report.mp3")" -gt 1000 ]

echo "All tests passed"
