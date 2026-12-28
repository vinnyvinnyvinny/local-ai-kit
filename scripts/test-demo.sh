#!/usr/bin/env bash
# Tests the demo page: loads its sample data, then asks its first question aloud. It uses
# containers and storage of its own, which it removes afterwards, and downloads about 2.5 GB of
# models. Usage: scripts/test-demo.sh
set -euo pipefail
cd "$(dirname "$0")/.."

export DEMO_PORT=19874 LOCAL_AI_API_KEY=test-key
page="http://localhost:$DEMO_PORT"
demo() { docker compose -p "local-ai-kit-demo-test-$$" -f demo/compose.yaml "$@"; }
trap 'code=$?; [ $code = 0 ] || demo logs --tail 20; demo down -v -t 5; exit $code' EXIT
post() { curl -fsS --max-time 300 "$page/$1" -H 'content-type: application/json' -d @-; }

echo "== Every service gets ready by itself"
demo up -d
for _ in $(seq 400); do
  status=$(curl -fsS "$page/status" || true)
  [[ "$status" == *'"ready"'* && "$status" != *'"waiting"'* ]] && break
  sleep 3
done
[[ "$status" == *'"ready"'* && "$status" != *'"waiting"'* ]] || { echo "Not ready: $status"; exit 1; }

echo "== The page's script has no mistakes that stop it running"
curl -fsS "$page/" | demo exec -T page node -e '
  const html = require("node:fs").readFileSync(0, "utf8");
  new (require("node:vm").Script)(html.match(/<script>([^]*)<\/script>/)[1]);'

echo "== The sample data loads"
events=$(jq '{notes: (.notes | join("\n")), links: (.links | join("\n"))}' demo/sample.json | post load)
jq -c 'del(.body)' <<<"$events"
jq -se 'any(.finished)' <<<"$events" >/dev/null

echo "== A spoken question gets a spoken answer"
events=$(jq '{question: .questions[0], sayIt: true}' demo/sample.json | post ask)
jq -c 'del(.sound, .numbers, .body, .links)' <<<"$events" | grep -v '"writing"'
jq -se 'any(.finished) and any(.step == "speak" and (.sound // "" | length) > 1000)' <<<"$events" >/dev/null
answer=$(jq -r 'select(.step == "llm" and .state == "done").text' <<<"$events")
# The dishes are only in local-graph, and Hill Dairy is only in local-search.
for part in pancakes omelette 'carrot cake' latte scones 'Hill Dairy'; do
  grep -qi "$part" <<<"$answer" || { echo "The answer leaves out: $part"; exit 1; }
done

echo "All tests passed"
