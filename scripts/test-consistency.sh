#!/usr/bin/env bash
# Checks that the five services follow the same rules: see CONVENTIONS.md. It uses containers and
# storage of its own, which it removes afterwards, and downloads local-embed's model (138 MB).
# Usage: scripts/test-consistency.sh
set -euo pipefail
cd "$(dirname "$0")/.."

id="local-ai-kit-consistency-test-$$"
export LOCAL_AI_NETWORK="$id" LOCAL_AI_API_KEY=test-key LOCAL_AI_READ_API_KEY=read-key LOCAL_AI_COLLECTION_KEYS=$'\none app-key things:read made-*:write\n' SPEAK_AUTO_DOWNLOAD=false TRANSCRIBE_AUTO_DOWNLOAD=false
export EMBED_PORT=19877 GRAPH_PORT=19875 SEARCH_PORT=19878 SPEAK_PORT=19879 TRANSCRIBE_PORT=19876
kit() { docker compose -p "$id" -f compose.yaml "$@"; }
trap 'code=$?; [ $code = 0 ] || kit logs --tail 20; kit down -v -t 5; exit $code' EXIT
kit up -d --wait

failed=0
# Usage: expect RULE STATUS JQ-TEST CURL-ARGUMENTS. The answer must have the status, and pass the test.
expect() {
  local rule="$1" status="$2" test="$3" answer
  shift 3
  answer=$(curl -s --max-time 60 -w '\n%{http_code}' "$@")
  if [[ "${answer##*$'\n'}" == $status ]] && jq -e "$test" <<<"${answer%$'\n'*}" >/dev/null 2>&1; then return; fi
  echo "NOT CONSISTENT: $tool: $rule. Expected $status and $test, but got ${answer//$'\n'/ }" | cut -c1-500
  failed=1
}
key=(-H 'Authorization: Bearer test-key')
json=("${key[@]}" -H 'Content-Type: application/json')
app=(-H 'Authorization: Bearer app-key' -H 'Content-Type: application/json')
reader=(-H 'Authorization: Bearer read-key' -H 'Content-Type: application/json')
# An error has a message for people and a code for apps.
code() { echo "(.error | type == \"string\" and length > 10) and .code == \"$1\""; }

for tool in embed graph search speak transcribe; do
  port="${tool^^}_PORT"
  url="http://localhost:${!port}"
  expect 'health needs no key' 200 '.status == "ok" and (.version | type == "string")' "$url/health"
  [ $tool = graph ] || expect 'health says if the model is ready' 200 '.model_ready | type == "boolean"' "$url/health"
  expect 'a key is needed' 401 "$(code invalid_api_key)" "$url/nowhere"
  expect 'other host names are refused' 403 "$(code forbidden)" "${key[@]}" -H 'Host: example.com' "$url/nowhere"
  expect 'other websites are refused' 403 "$(code forbidden)" "${key[@]}" -H 'Origin: https://example.com' "$url/nowhere"
  expect 'an unknown address' 404 "$(code not_found)" "${key[@]}" "$url/nowhere"
  expect 'an unknown address, with the read-only key' 404 "$(code not_found)" "${reader[@]}" "$url/nowhere"
  expect 'what the main key allows' 200 '.access == "read_write"' "${key[@]}" "$url/access"
  expect 'what the read-only key allows' 200 '.access == "read_only"' "${reader[@]}" "$url/access"
  case $tool in
    graph | search)
      list='[.collections[].name]'
      expect 'collections are listed' 200 "$list == []" "${key[@]}" "$url/collections"
      expect 'an unknown collection' 404 "$(code unknown_collection)" "${key[@]}" "$url/collections/none"
      expect 'an empty delete that says it is JSON' 404 "$(code unknown_collection)" "${json[@]}" -X DELETE "$url/collections/none"
      ;;
    *)
      expect 'an unknown model' 404 "$(code unknown_model)" "${key[@]}" -X POST "$url/models/none/pull"
      expect 'an empty request that says it is JSON' 404 "$(code unknown_model)" "${json[@]}" -X POST "$url/models/none/pull"
      # local-embed answers with the list alone. See "Known differences".
      expect 'models are described' 200 '(.models? // .) | length > 0 and all(has("name") and has("size_mb") and has("downloaded") and has("downloading") and has("download_error"))' "${key[@]}" "$url/models"
      expect 'the read-only key can list models' 200 '(.models? // .) | length > 0' "${reader[@]}" "$url/models"
      expect "the read-only key can't download a model" 403 "$(code read_only_key)" "${reader[@]}" -X POST "$url/models/none/pull"
      expect 'errors under /v1' 404 '.error.code == "not_found" and (.error.message | length > 10)' "${key[@]}" "$url/v1/nowhere"
      ;;
  esac
done

echo "Waiting for local-embed's model, to compare the tools that store things"
for _ in $(seq 200); do
  curl -fsS "http://localhost:$SEARCH_PORT/health" | grep -q '"model_ready":true' && break
  sleep 1
done

# The same three things in each tool, and the same questions about them. A question about everything
# is "find" in local-graph, and "search" in local-search.
labels() { echo '"labels": {"kind": "tool", "tags": ["red", "big"]}'; }
for tool in graph search; do
  port="${tool^^}_PORT"
  url="http://localhost:${!port}/collections/things"
  if [ $tool = graph ]; then
    expect 'storing' 200 .things "${json[@]}" -X PUT "$url/things" -d "{\"things\": [{\"id\": \"a\", $(labels)}, {\"id\": \"b\", $(labels)}, {\"id\": \"c\", \"labels\": {\"kind\": \"toy\"}}]}"
    ask="$url/find" all='"filter": {"kind": ["tool", "toy"]}' some='"filter": {"kind": "tool", "tags": ["red", "blue"]}'
  else
    expect 'storing' '20[02]' '.documents == 3' "${json[@]}" -X PUT "$url/documents" -d "{\"wait\": true, \"documents\": [{\"id\": \"a\", \"text\": \"A hammer\", $(labels)}, {\"id\": \"b\", \"text\": \"A saw\", $(labels)}, {\"id\": \"c\", \"text\": \"A kite\", \"labels\": {\"kind\": \"toy\"}}]}"
    for _ in $(seq 60); do curl -fsS "${key[@]}" "$url" | jq -e '.waiting == 0' >/dev/null && break; sleep 1; done
    ask="$url/search" all='"query": "thing", "filter": {"kind": ["tool", "toy"]}' some='"query": "thing", "filter": {"kind": "tool", "tags": ["red", "blue"]}'
  fi
  expect 'complete, with everything' 200 '.complete == true and (has("stopped_by") | not) and (.results | length) == 3' "${json[@]}" "$ask" -d "{$all}"
  expect 'complete, with exactly the limit' 200 '.complete == true and (has("stopped_by") | not) and (.results | length) == 3' "${json[@]}" "$ask" -d "{$all, \"limit\": 3}"
  expect 'not complete, because of the limit' 200 '.complete == false and .stopped_by == "limit" and (.results | length) == 2' "${json[@]}" "$ask" -d "{$all, \"limit\": 2}"
  [ $tool = search ] || expect 'more to find with more steps' 200 '.complete == true and .more_steps == false' "${json[@]}" "$url/connected" -d '{"from": "a"}'
  expect 'filters' 200 '[.results[].id] | sort == ["a", "b"]' "${json[@]}" "$ask" -d "{$some}"
  expect 'an unknown field' 400 "$(code invalid_request)" "${json[@]}" "$ask" -d "{$all, \"nonsense\": 1}"
  expect 'a body that is not JSON' 400 "$(code invalid_request)" "${json[@]}" "$ask" -d '{bad'
  # What is stored, a page at a time.
  things=$([ $tool = graph ] && echo things || echo documents)
  expect 'listing, with more to come' 200 ".complete == false and .stopped_by == \"limit\" and .next == \"b\" and .total == 3 and [.$things[].id] == [\"a\", \"b\"]" "${json[@]}" "$url/$things/list" -d '{"limit": 2}'
  expect 'listing the rest' 200 ".complete == true and (has(\"next\") | not) and [.$things[].id] == [\"c\"]" "${json[@]}" "$url/$things/list" -d '{"limit": 2, "after": "b"}'
  expect 'listing by part of an id' 200 ".total == 1 and [.$things[].id] == [\"c\"]" "${json[@]}" "$url/$things/list" -d '{"match": "C", "filter": {"kind": "toy"}}'

  expect 'the read-only key can ask' 200 '(.results | length) == 3' "${reader[@]}" "$ask" -d "{$all}"
  expect 'the read-only key can list' 200 '.total == 3' "${reader[@]}" "$url/$things/list" -d '{}'
  expect "the read-only key can't store" 403 "$(code read_only_key)" "${reader[@]}" -X PUT "$url/$things" -d "{\"$things\": []}"
  expect "the read-only key can't delete" 403 "$(code read_only_key)" "${reader[@]}" -X DELETE "$url"

  all_of_them="http://localhost:${!port}/collections"
  expect "an app's key can read its collection" 200 '(.results | length) == 3' "${app[@]}" "$ask" -d "{$all}"
  expect "an app's key can't change one that it can only read" 403 "$(code read_only_key)" "${app[@]}" -X DELETE "$url"
  expect "an app's key can't use another collection" 403 "$(code collection_not_allowed)" "${app[@]}" "$all_of_them/none"
  expect "an app's key can use names that start its way" 404 "$(code unknown_collection)" "${app[@]}" -X DELETE "$all_of_them/made-up"
  expect "an app's key lists only its own" 200 '[.collections[].name] == ["things"]' "${app[@]}" "$all_of_them"
  expect "what an app's key allows" 200 '.access == "read_write" and .collections == [{"name": "things", "access": "read_only"}, {"name": "made-*", "access": "read_write"}]' "${app[@]}" "http://localhost:${!port}/access"

  curl -fsS "${key[@]}" "$url/export" -o /dev/null
  expect 'importing over a collection' 409 "$(code collection_exists)" "${key[@]}" -H 'Content-Type: application/x-ndjson' "$url/import" -d '{}'
done
for tool in embed speak transcribe; do
  port="${tool^^}_PORT"
  expect 'a body that is not JSON' 400 "$(code invalid_request)" "${json[@]}" "http://localhost:${!port}/models/none/pull" -d '{bad'
  expect "an app's key only opens the tools that store things" 401 "$(code invalid_api_key)" "${app[@]}" "http://localhost:${!port}/models"
done

echo "An app's key alone closes both tools that store things"
LOCAL_AI_API_KEY= LOCAL_AI_READ_API_KEY= kit up -d --wait local-graph local-search
for tool in graph search; do
  port="${tool^^}_PORT"
  expect "only an app's key: a key is needed" 401 "$(code invalid_api_key)" "http://localhost:${!port}/collections"
  expect "only an app's key: it works" 200 '[.collections[].name] == ["things"]' "${app[@]}" "http://localhost:${!port}/collections"
done
export LOCAL_AI_COLLECTION_KEYS=

echo "With only the read-only key, nobody can make changes, and the tools can still use each other"
LOCAL_AI_API_KEY= kit up -d --wait
for tool in embed graph search speak transcribe; do
  port="${tool^^}_PORT"
  url="http://localhost:${!port}"
  expect 'only the read-only key: a key is needed' 401 "$(code invalid_api_key)" "$url/access"
  expect 'only the read-only key: the old main key is refused' 401 "$(code invalid_api_key)" "${key[@]}" "$url/access"
  expect 'only the read-only key: what it allows' 200 '.access == "read_only"' "${reader[@]}" "$url/access"
  change=$([[ $tool = graph || $tool = search ]] && echo collections/things || echo models/none)
  method=$([[ $tool = transcribe ]] && echo POST || echo DELETE)
  [ $tool = transcribe ] && change=models/unload
  expect "only the read-only key: it can't change anything" 403 "$(code read_only_key)" "${reader[@]}" -X $method "$url/$change"
done
tool=search
# This is only ready if local-embed accepts the key that local-search sends.
expect 'only the read-only key: local-search can use local-embed' 200 '.model_ready == true' "http://localhost:$SEARCH_PORT/health"
expect 'only the read-only key: searching what was stored' 200 '(.results | length) == 3' "${reader[@]}" "http://localhost:$SEARCH_PORT/collections/things/search" -d '{"query": "thing"}'

[ $failed = 0 ] || exit 1
echo "All tests passed"
