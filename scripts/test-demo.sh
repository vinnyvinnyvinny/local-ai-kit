#!/usr/bin/env bash
# Tests the demo: starts it as part of the kit, loads its sample data, asks its first question aloud,
# then deletes the data. It uses containers and storage of its own, which it removes afterwards, and
# downloads about 2.5 GB of models. Usage: scripts/test-demo.sh
set -euo pipefail
cd "$(dirname "$0")/.."

export DEMO_PORT=19870 EMBED_PORT=19877 GRAPH_PORT=19875 SEARCH_PORT=19878 SPEAK_PORT=19879 TRANSCRIBE_PORT=19876
id="local-ai-kit-demo-test-$$"
# Some tools have their own key, which the demo should then send them. local-speak has none.
export LOCAL_AI_API_KEY=test-key EMBED_API_KEY=embed-key GRAPH_API_KEY=graph-key SPEAK_API_KEY= LOCAL_AI_NETWORK="$id"
page="http://localhost:$DEMO_PORT"
# In a folder of its own, as people download only this file.
folder=$(mktemp -d)
cp compose.yaml "$folder"
kit() { docker compose -p "$id" -f "$folder/compose.yaml" "$@"; }
trap 'code=$?; [ $code = 0 ] || kit --profile demo logs --tail 20; kit --profile demo down -v -t 5; rm -r "$folder"; exit $code' EXIT
post() { curl -fsS --max-time 300 "$page/$1" -H 'content-type: application/json' -d @-; }
# What is in local-search and local-graph: their names of collections.
collections() { for at in "$SEARCH_PORT test-key" "$GRAPH_PORT graph-key"; do curl -fsS "http://localhost:${at% *}/collections" -H "authorization: Bearer ${at#* }" | jq -r '.collections[].name'; done | xargs; }

echo "== The kit leaves the demo out unless it's asked for"
[ "$(kit config --services | grep -c demo)" = 0 ]

echo "== One command starts it, with the kit's own tools, and everything gets ready by itself"
kit up -d demo
[ "$(kit --profile demo ps --services | sort | xargs)" = "demo demo-llm local-embed local-graph local-search local-speak local-transcribe" ]
for _ in $(seq 400); do
  status=$(curl -fsS "$page/status" || true)
  [[ "$status" == *'"ready"'* && "$status" != *'"waiting"'* ]] && break
  sleep 3
done
[[ "$status" == *'"ready"'* && "$status" != *'"waiting"'* ]] || { echo "Not ready: $status"; exit 1; }

echo "== The page's script has no mistakes that stop it running"
curl -fsS "$page/" | kit exec -T demo node -e '
  const html = require("node:fs").readFileSync(0, "utf8");
  new (require("node:vm").Script)(html.match(/<script>([^]*)<\/script>/)[1]);'

echo "== The sample data loads, next to what is there already"
curl -fsS -X PUT "http://localhost:$SEARCH_PORT/collections/demo/documents" -H 'authorization: Bearer test-key' \
  -H 'content-type: application/json' -d '{"documents": [{"id": "mine", "text": "Not part of the demo."}]}' >/dev/null
events=$(jq '{notes: (.notes | join("\n")), links: (.links | join("\n"))}' demo/sample.json | post load)
jq -c 'del(.body)' <<<"$events"
jq -se 'any(.finished)' <<<"$events" >/dev/null
[ "$(collections)" = "demo local-ai-kit-demo local-ai-kit-demo" ]

echo "== A spoken question gets a spoken answer"
events=$(jq '{question: .questions[0], sayIt: true}' demo/sample.json | post ask)
jq -c 'del(.sound, .numbers, .body, .links)' <<<"$events" | grep -v '"writing"'
jq -se 'any(.finished) and any(.step == "speak" and (.sound // "" | length) > 1000)' <<<"$events" >/dev/null
answer=$(jq -r 'select(.step == "llm" and .state == "done").text' <<<"$events")
# The dishes are only in local-graph, and Hill Dairy is only in local-search.
for part in pancakes omelette 'carrot cake' latte scones 'Hill Dairy'; do
  grep -qi "$part" <<<"$answer" || { echo "The answer leaves out: $part"; exit 1; }
done

echo "== Its data can be deleted, and nothing else goes with it"
post delete </dev/null >/dev/null
[ "$(collections)" = demo ]

echo "== It can be turned off, and the tools stay"
kit rm -sf demo demo-llm
[ "$(kit --profile demo ps --services | sort | xargs)" = "local-embed local-graph local-search local-speak local-transcribe" ]

echo "All tests passed"
