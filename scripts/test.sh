#!/usr/bin/env bash
# Tests both ways of using the services, with containers and storage of its own, which it
# removes afterwards. It downloads about 970 MB of models, 830 MB of them in the first part.
# Usage: scripts/test.sh
set -euo pipefail
cd "$(dirname "$0")/.."

id="local-ai-kit-test-$$"
export LOCAL_AI_NETWORK="$id" EMBED_PORT=19877 GRAPH_PORT=19875 SEARCH_PORT=19878 SPEAK_PORT=19879 TRANSCRIBE_PORT=19876
app() { docker compose -p "$id-app" -f example/compose.yaml "$@"; }
# In a folder of its own, as people download only this file.
one_file=$(mktemp -d)
cp compose.yaml "$one_file"
alone() { docker compose -p "$id" -f "$one_file/compose.yaml" "$@"; }
trap 'code=$?; docker rm -f -v "$id-shared" >/dev/null 2>&1; [ $code = 0 ] || { app logs --tail 20; alone logs --tail 20; }; app down -v -t 5; alone down -v -t 5; rm -r "$one_file"; exit $code' EXIT

echo "== compose.yaml matches the files it is built from"
node scripts/build-compose.mjs --check

echo "== Inside an app: models arrive by themselves, and all five work together, with a key"
LOCAL_AI_API_KEY=test-key app run --rm app

echo "== On their own: one service can run without the others"
export EMBED_AUTO_DOWNLOAD=false SPEAK_AUTO_DOWNLOAD=false TRANSCRIBE_AUTO_DOWNLOAD=false
alone up -d --wait local-embed
[ "$(alone ps --services)" = local-embed ]

echo "== On their own: local-graph needs none of the others"
alone down -t 5
alone up -d --wait local-graph
[ "$(alone ps --services)" = local-graph ]
alone down -t 5

echo "== On their own: local-search brings local-embed with it"
alone up -d --wait local-search
[ "$(alone ps --services | sort | xargs)" = "local-embed local-search" ]

echo "== On their own: local-search can use a local-embed that is already running"
alone down -t 5
export SEARCH_EMBED_URL=http://shared-embed:9877 EMBED_COPIES=0
alone up -d --wait local-search
[ "$(alone ps --services | xargs)" = local-search ]
image=$(sed -n 's/^ *image: //p' embed/compose.yaml)
docker run -d --name "$id-shared" --network "$id" --network-alias shared-embed -e ALLOWED_HOSTS=shared-embed -e EMBED_AUTO_DOWNLOAD=true "$image" >/dev/null
for _ in $(seq 300); do
  curl -fsS "http://localhost:$SEARCH_PORT/health" | grep -q '"model_ready":true' && break
  sleep 1
done
curl -fsS "http://localhost:$SEARCH_PORT/health" | grep -q '"model_ready":true'
docker rm -f -v "$id-shared" >/dev/null
unset SEARCH_EMBED_URL EMBED_COPIES

echo "== On their own: all five, for this computer only"
alone up -d --wait
for port in "$EMBED_PORT" "$SEARCH_PORT" "$SPEAK_PORT" "$TRANSCRIBE_PORT"; do
  # Downloads are off, so a model here would mean the setting was ignored.
  curl -fsS "http://localhost:$port/health" | grep -q '"model_ready":false'
done
curl -fsS "http://localhost:$GRAPH_PORT/health" | grep -q '"status":"ok"' # It has no model.
[ "$(alone ps --format '{{range .Publishers}}{{.URL}} {{end}}' | tr ' ' '\n' | sort -u | xargs)" = 127.0.0.1 ]

echo "== On their own: with a key, only requests that send it are answered"
LOCAL_AI_API_KEY=test-key alone up -d --wait
for address in "$EMBED_PORT/models" "$GRAPH_PORT/collections" "$SEARCH_PORT/collections" "$SPEAK_PORT/models" "$TRANSCRIBE_PORT/models"; do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$address")" = 401 ]
  curl -fsS "http://localhost:$address" -H 'authorization: Bearer test-key' >/dev/null
done

echo "== On their own: a tool can have its own key beside the shared one, or none"
LOCAL_AI_API_KEY=test-key GRAPH_API_KEY=graph-key SPEAK_API_KEY=open alone up -d --wait
status() { curl -s -o /dev/null -w '%{http_code}' "http://localhost:$1" ${2:+-H "authorization: Bearer $2"}; }
[ "$(status "$GRAPH_PORT/collections" graph-key) $(status "$GRAPH_PORT/collections" test-key) $(status "$GRAPH_PORT/collections")" = "200 200 401" ]
[ "$(status "$SPEAK_PORT/models")" = 200 ]
for address in "$EMBED_PORT/models" "$SEARCH_PORT/collections" "$TRANSCRIBE_PORT/models"; do
  [ "$(status "$address" test-key) $(status "$address" graph-key) $(status "$address")" = "200 401 401" ]
done

echo "== On their own: a shared read-only key works everywhere, and alone it makes every tool read-only"
# Usage: access TOOL [KEY]. Says read_write, read_only, or invalid_api_key if it's refused.
access() { local port="${1^^}_PORT"; curl -s "http://localhost:${!port}/access" ${2:+-H "authorization: Bearer $2"} | jq -r '.access // .code'; }
# Usage: allows TOOL NO-KEY READ-KEY MAIN-KEY, with what each should be allowed.
allows() {
  local got="$(access "$1") $(access "$1" read-key) $(access "$1" test-key)"
  [ "$got" = "$2 $3 $4" ] || { echo "$1 allows $got, not $2 $3 $4"; exit 1; }
}
LOCAL_AI_API_KEY=test-key LOCAL_AI_READ_API_KEY=read-key alone up -d --wait
for tool in embed graph search speak transcribe; do allows $tool invalid_api_key read_only read_write; done
LOCAL_AI_READ_API_KEY=read-key alone up -d --wait
for tool in embed graph search speak transcribe; do allows $tool invalid_api_key read_only invalid_api_key; done

echo "== On their own: an empty main key never opens a tool, only the word \"open\" does"
LOCAL_AI_API_KEY=test-key LOCAL_AI_READ_API_KEY=read-key SPEAK_API_KEY=open GRAPH_API_KEY= TRANSCRIBE_API_KEY= EMBED_READ_API_KEY= alone up -d --wait
allows speak read_write read_write read_write
for tool in graph search transcribe; do allows $tool invalid_api_key read_only read_write; done
allows embed invalid_api_key invalid_api_key read_write

echo "== On their own: without a key, a tool that other devices can reach doesn't start, unless it is meant to be open"
alone rm -sf local-graph >/dev/null
if LOCAL_AI_BIND_ADDRESS=0.0.0.0 GRAPH_API_KEY= alone up -d --wait local-graph 2>/dev/null; then echo "It started without a key"; exit 1; fi
alone logs local-graph | grep 'Other devices can connect' >/dev/null
alone rm -sf local-graph >/dev/null
# Told that others can connect, but only opened to this computer, so that the test lets nobody in.
image=$(sed -n 's/^ *image: //p' graph/compose.yaml)
for key in open graph-key; do
  docker run -d --name "$id-shared" -e BIND_ADDRESS=0.0.0.0 -e API_KEY=$key -p "127.0.0.1:$GRAPH_PORT:9875" "$image" >/dev/null
  for _ in $(seq 30); do curl -fsS "http://localhost:$GRAPH_PORT/health" >/dev/null 2>&1 && break; sleep 1; done
  [ "$(status "$GRAPH_PORT/collections")" = "$([ $key = open ] && echo 200 || echo 401)" ]
  docker rm -f -v "$id-shared" >/dev/null
done

echo "== On their own: a tool's own keys only work there, and the shared ones work everywhere"
LOCAL_AI_API_KEY=test-key LOCAL_AI_READ_API_KEY=read-key GRAPH_API_KEY=graph-key GRAPH_READ_API_KEY=graph-read-key alone up -d --wait
for tool in embed graph search speak transcribe; do allows $tool invalid_api_key read_only read_write; done
[ "$(access graph graph-key) $(access graph graph-read-key)" = "read_write read_only" ]
for tool in embed search speak transcribe; do [ "$(access $tool graph-key) $(access $tool graph-read-key)" = "invalid_api_key invalid_api_key" ]; done
# Even without a shared main key, a tool's own opens it.
LOCAL_AI_READ_API_KEY=read-key GRAPH_API_KEY=graph-key alone up -d --wait
[ "$(access graph graph-key) $(access graph read-key) $(access speak read-key) $(access speak graph-key)" = "read_write read_only read_only invalid_api_key" ]

echo "== On their own: a tool can have apps of its own beside the shared ones, or none"
LOCAL_AI_API_KEY=test-key LOCAL_AI_COLLECTION_KEYS='everywhere shared-app notes:read' GRAPH_COLLECTION_KEYS='here graph-app notes:write' alone up -d --wait local-graph local-search
[ "$(access graph shared-app) $(access graph graph-app) $(access search shared-app) $(access search graph-app)" = "read_only read_write read_only invalid_api_key" ]
LOCAL_AI_API_KEY=test-key LOCAL_AI_COLLECTION_KEYS='everywhere shared-app notes:read' GRAPH_COLLECTION_KEYS= alone up -d --wait local-graph
[ "$(access graph shared-app) $(access graph test-key)" = "invalid_api_key read_write" ]

echo "== On their own: any of them can be turned off while running, and on again"
for tool in embed graph search speak transcribe; do
  env "${tool^^}_COPIES=0" "${tool^^}_PULL=never" docker compose -p "$id" -f "$one_file/compose.yaml" up -d --wait
  [ "$(alone ps --services | sort | xargs)" = "$(printf 'local-%s\n' embed graph search speak transcribe | grep -vx "local-$tool" | xargs)" ]
done
alone up -d --wait
[ "$(alone ps --services | wc -l)" = 5 ]

echo "== On their own: containers from other projects can join the network"
docker run --rm --network "$id" node:24-bookworm-slim node -e '
  const urls = ["http://local-embed:9877", "http://local-graph:9875", "http://local-search:9878", "http://local-speak:9879", "http://local-transcribe:9876"];
  Promise.all(urls.map(async url => { if (!(await fetch(url + "/health")).ok) throw new Error(url); }))'

echo "All tests passed"
