#!/usr/bin/env bash
# Checks a running copy of the kit's language model: that it answers, wants its key, and doesn't answer
# web pages on other sites. An empty KEY means that it should need none.
# Usage: scripts/test-llm.sh URL KEY
set -euo pipefail
url="$1" key="$2"
for _ in $(seq 400); do curl -fs "$url/health" >/dev/null && break; sleep 2; done
status() { curl -s -o /dev/null -w '%{http_code}' "$url/v1/chat/completions" -H 'content-type: application/json' "$@" -d '{"messages": [{"role": "user", "content": "Say yes."}], "max_tokens": 3}'; }
expect() { [ "$2" = "$3" ] || { echo "$1: got $2, not $3"; exit 1; }; }

if [ -n "$key" ]; then
  expect "Without a key" "$(status)" 401
  expect "With a wrong key" "$(status -H 'authorization: Bearer wrong')" 401
fi
send=(-H "authorization: Bearer ${key:-any}" -H 'content-type: application/json')
expect "A page on another site" "$(curl -s -D - -o /dev/null "$url/v1/models" "${send[@]}" -H 'origin: https://example.com' | grep -ci 'access-control-allow-origin: \(\*\|https://example.com\)' || true)" 0

answer=$(curl -fsS "$url/v1/chat/completions" "${send[@]}" -d '{"temperature": 0, "max_tokens": 60, "messages": [
  {"role": "system", "content": "Answer from the note alone, in one short sentence."},
  {"role": "user", "content": "Note: Bins go out on Tuesday evening.\n\nQuestion: When do the bins go out?"}]}' | jq -r '.choices[0].message.content')
echo "$answer"
grep -qi tuesday <<<"$answer"

# The guides ask for answers in a fixed shape.
curl -fsS "$url/v1/chat/completions" "${send[@]}" -d '{"temperature": 0, "max_tokens": 60, "messages": [{"role": "user", "content": "Bins go out on Tuesday. Which day?"}],
  "response_format": {"type": "json_schema", "json_schema": {"name": "day", "strict": true, "schema": {"type": "object", "properties": {"day": {"type": "string", "enum": ["Monday", "Tuesday"]}}, "required": ["day"], "additionalProperties": false}}}}' |
  jq -e '.choices[0].message.content | fromjson | .day == "Tuesday"' >/dev/null
