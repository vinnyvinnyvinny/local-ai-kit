#!/usr/bin/env bash
# Starts an earlier release of the kit, stores something in each tool that keeps data, then switches
# to this copy's compose.yaml, as an update does. The data, the models and the addresses must still
# be there. It starts from the newest release, or the one you name, from 0.9.0 on.
# It downloads about 200 MB of models. Usage: scripts/test-upgrade.sh [VERSION]
set -euo pipefail
cd "$(dirname "$0")/.."

# GitHub sends this address on to the newest release.
latest=$(curl -fsS -o /dev/null -w '%{redirect_url}' https://github.com/vinnyvinnyvinny/local-ai-kit/releases/latest)
from="${1:-${latest##*/}}"
from="v${from#v}"
id="local-ai-kit-upgrade-test-$$"
work=$(mktemp -d)
# local-transcribe is left out, as it stores nothing but its 630 MB model.
cat >"$work/.env" <<END
LOCAL_AI_NETWORK=$id
LOCAL_AI_API_KEY=test-key
EMBED_PORT=19877
GRAPH_PORT=19875
SEARCH_PORT=19878
SPEAK_PORT=19879
TRANSCRIBE_COPIES=0
TRANSCRIBE_PULL=never
END
kit() { docker compose -p "$id" --project-directory "$work" -f "$work/compose.yaml" "$@"; }
trap 'code=$?; [ $code = 0 ] || kit logs --tail 20; kit down -v -t 5; rm -r "$work"; exit $code' EXIT
send() { curl -fsS -X "$1" "http://localhost:$2" -H 'authorization: Bearer test-key' -H 'content-type: application/json' ${3:+-d "$3"}; }
ready() {
  for port in 19877 19878 19879; do
    for _ in $(seq 200); do
      curl -fsS "http://localhost:$port/health" 2>/dev/null | grep -q '"model_ready":true' && continue 2
      sleep 1
    done
    echo "No model on port $port"; return 1
  done
}
ask() {
  send POST 19878/collections/notes/search '{"query": "When do I put the rubbish out?", "limit": 1}' | jq -c '.results[0] | {id, chunk, labels}'
  send POST 19875/collections/home/connected '{"from": "Sam", "follow": {"done by": "in"}}' | jq -c '[.results[].id]'
}

echo "== Storing data with $from"
curl -fsS -o "$work/compose.yaml" "https://raw.githubusercontent.com/vinnyvinnyvinny/local-ai-kit/$from/compose.yaml"
kit up -d --wait
ready
send PUT 19878/collections/notes/documents '{"wait": true, "documents": [{"id": "bins", "text": "Bins go out on Tuesday evening.", "labels": {"area": "home"}}, {"id": "boiler", "text": "The boiler was last serviced in March."}]}' >/dev/null
send PUT 19875/collections/home/links '{"source": "rota", "links": [{"from": "bins", "type": "done by", "to": "Sam"}], "allow_new_types": true}' >/dev/null
before=$(ask)
[ "$before" = '{"id":"bins","chunk":"Bins go out on Tuesday evening.","labels":{"area":"home"}}
["bins"]' ] || { echo "Unexpected: $before"; exit 1; }

echo "== Updating to this copy"
cp compose.yaml "$work/compose.yaml"
# With downloads off, a model that is ready was kept.
export EMBED_AUTO_DOWNLOAD=false SPEAK_AUTO_DOWNLOAD=false
kit up -d --wait
ready
after=$(ask)
[ "$after" = "$before" ] || { echo "Before: $before"; echo "After: $after"; exit 1; }

echo "Upgrade test passed, from $from"
