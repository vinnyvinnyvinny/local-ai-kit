#!/usr/bin/env bash
# Runs the commands and code in docs/ against the services, so the guides can't go out of date
# unnoticed. Code whose first line is a comment with a file name is saved under that name. Commands
# after "<!-- not run by the test -->" are skipped. It uses containers and storage of its own, which
# it removes afterwards. It downloads about 970 MB of models, and OpenAI's Python library.
# Usage: scripts/test-docs.sh
set -euo pipefail
cd "$(dirname "$0")/.."

kit_id="local-ai-kit-docs-test-$$"
export EMBED_PORT=19877 GRAPH_PORT=19875 SEARCH_PORT=19878 SPEAK_PORT=19879 TRANSCRIBE_PORT=19876
work=$(mktemp -d)
kit() { LOCAL_AI_NETWORK="$kit_id" docker compose -p "$kit_id" -f compose.yaml "$@"; }
app() { docker compose -p "$kit_id-app" -f "$work/README/compose.yaml" "$@"; }
trap 'code=$?; [ $code = 0 ] || kit logs --tail 20; [ ! -f "$work/README/compose.yaml" ] || app down -v -t 5; kit down -v -t 5; rm -rf "$work"; exit $code' EXIT

kit up -d
# Python runs in a container, so that nothing needs installing here.
mkdir "$work/bin" "$work/python"
in_python="docker run --rm --network host --user $(id -u):$(id -g) -v $work:$work -e PYTHONPATH=$work/python python:3.13-slim"
$in_python pip install -q --no-cache-dir --target "$work/python" openai
printf '#!/bin/sh\nexec %s sh -c "cd $PWD && python3 $1"\n' "$in_python" >"$work/bin/python3"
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

for guide in docs/*.md; do
  name=$(basename "$guide" .md)
  mkdir "$work/$name"
  node scripts/docs-blocks.mjs "$guide" "$work/$name"
  echo "== $guide"
  # curl -f, so that a request the service refuses counts as a failure.
  (cd "$work/$name" && curl() { command curl -fsS "$@"; } && export -f curl && COMPOSE_PROJECT_NAME="$kit_id-app" bash -euo pipefail -x commands.sh) >"$work/$name.log" 2>&1 ||
    { cat "$work/$name.log"; echo "A command in $guide failed"; exit 1; }
done

echo "== The answers are what the guides say"
check() { grep -qi -- "$2" "$work/$1.log" || { cat "$work/$1.log"; echo "$1.md didn't give: $2"; exit 1; }; }
check README '^Bins go out on Tuesday evening'
check search 'visitors: Visitors sign in at reception'
check search '"id":"leave"'
check graph '^- Dishwasher X200'
check speak 'Saved booking.mp3'
check embed '^Bins go out on Tuesday evening'
check embed '^768'
[ "$(grep -ciE '^(\{"transcript":")?the meeting is on thursday' "$work/transcribe.log")" -ge 3 ] || { cat "$work/transcribe.log"; echo "transcribe.md didn't hear the sentence"; exit 1; }
grep -qi thursday "$work/transcribe/meeting.srt"
[ "$(wc -c <"$work/speak/report.mp3")" -gt 1000 ]

echo "All tests passed"
