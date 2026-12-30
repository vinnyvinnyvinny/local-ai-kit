#!/usr/bin/env bash
# Tests apps' keys: makes them with the helper, as a person would, then checks what they open. It uses
# containers and storage of its own, which it removes afterwards, and downloads no models.
# Usage: scripts/test-apps.sh
set -euo pipefail
cd "$(dirname "$0")/.."

id="local-ai-kit-apps-test-$$"
work=$(mktemp -d)
cp compose.yaml "$work"
settings() { printf '%s\n' "# My settings" "LOCAL_AI_NETWORK=$id" GRAPH_PORT=19875 SEARCH_PORT=19878 EMBED_PORT=19877 EMBED_AUTO_DOWNLOAD=false "$@"; }
kit() { docker compose -p "$id" --project-directory "$work" -f "$work/compose.yaml" "$@"; }
trap 'code=$?; [ $code = 0 ] || kit logs --tail 20; kit --profile "*" down -v -t 5; rm -rf "$work"; exit $code' EXIT
# Usage: helper ANSWER... Each is a line that the person types.
helper() { printf '%s\n' "$@" | kit run --rm -T apps 2>"$work/errors" || { cat "$work/errors"; return 1; }; }
fail() { echo "FAILED: $1"; exit 1; }
# Usage: has TEXT PART
has() { [[ $1 == *"$2"* ]] || fail "expected \"$2\" in: $1"; }
# Usage: key_of APP [WHICH]. Reads it from .env, as nothing else has to.
key_of() { awk -v app="$1" '$1 == app { print $2 }' "$work/.env" | sed -n "${2:-1}p"; }
# Usage: status PORT PATH KEY [CURL-ARGUMENTS]
status() { local url="http://localhost:$1/$2" key="$3"; shift 3; curl -s -o /dev/null -w '%{http_code}' "$url" ${key:+-H "authorization: Bearer $key"} -H 'content-type: application/json' "$@"; }
# Usage: expect WHAT GOT WANTED
expect() { [ "$2" = "$3" ] || fail "$1: got $2, not $3"; }
store() { if [ "$1" = 19875 ]; then status "$1" "collections/$2/things" "$3" -X PUT -d '{"things": [{"id": "a"}]}'; else status "$1" "collections/$2/documents" "$3" -X PUT -d '{"documents": [{"id": "a", "text": "Hello"}]}'; fi; }

echo "== The helper makes the first key, and a main one, as the tools were open"
settings >"$work/.env"
chmod 640 "$work/.env"
owner=$(stat -c '%u:%g %a' "$work/.env")
kit up -d --wait local-graph local-search
expect 'open at first' "$(store 19875 recipes '') $(store 19878 private '')" '200 202'
said=$(helper 1 recipes yes recipes shared yes yes 5)
has "$said" 'Collections there are now: private, recipes'
has "$said" 'needed no key'
has "$said" 'recipes can read and change recipes; can only read shared.'
expect "the file's owner and permissions" "$(stat -c '%u:%g %a' "$work/.env")" "$owner"
expect 'the rest of the file' "$(head -6 "$work/.env")" "$(settings)"
[ -z "$(find "$work" -name '.env.new*')" ] || fail 'it left a file behind'
main=$(sed -n 's/^GRAPH_API_KEY=//p' "$work/.env")
expect 'the main key' "${#main} $(sed -n 's/^SEARCH_API_KEY=//p' "$work/.env")" "64 $main"
has "$said" "$main"
has "$said" "$(key_of recipes)"

echo "== It adds apps that share collections"
helper 1 work yes 'work-*' '' yes 1 assistant yes '' 'recipes, work-notes' yes 5 >/dev/null
kit up -d --wait local-graph local-search
recipes=$(key_of recipes) work_key=$(key_of work) assistant=$(key_of assistant)
for port in 19875 19878; do
  stored=$([ $port = 19875 ] && echo 200 || echo 202)
  expect "$port: no key" "$(status $port collections '')" 401
  expect "$port: the main key" "$(status $port collections/$([ $port = 19875 ] && echo recipes || echo private) "$main")" 200
  expect "$port: storing in its own" "$(store $port recipes "$recipes") $(store $port work-notes "$work_key")" "$stored $stored"
  expect "$port: storing in others" "$(store $port shared "$recipes") $(store $port recipes "$work_key") $(store $port work-notes "$assistant")" '403 403 403'
  expect "$port: reading both" "$(status $port collections/recipes "$assistant") $(status $port collections/work-notes "$assistant")" '200 200'
  expect "$port: reading others" "$(status $port collections/private "$assistant") $(status $port collections/work-notes "$recipes")" '403 403'
  listed=$(curl -fsS "http://localhost:$port/collections" -H "authorization: Bearer $assistant" | jq -c '[.collections[].name]')
  expect "$port: listing" "$listed" '["recipes","work-notes"]'
done

echo "== It changes what an app can use, replaces its key, and removes it"
helper 2 assistant yes '' recipes yes 5 >/dev/null
expect 'the same key' "$(key_of assistant)" "$assistant"
helper 3 recipes yes 5 >/dev/null
fresh=$(key_of recipes 2)
kit up -d --wait local-graph
expect 'both keys for now' "$(status 19875 collections/recipes "$recipes") $(status 19875 collections/recipes "$fresh")" '200 200'
expect 'changed' "$(status 19875 collections/work-notes "$assistant")" 403
helper 3 recipes yes 4 work yes 5 >/dev/null
kit up -d --wait local-graph
expect 'only the new key' "$(status 19875 collections/recipes "$recipes") $(status 19875 collections/recipes "$fresh") $(status 19875 collections "$work_key")" '401 200 401'

echo "== An app can have different access in each tool, and the helper refuses the old names of the list"
said=$(helper 1 mixed no '' recipes recipes '' yes 1 finder no '' '' '' recipes yes 5)
has "$said" 'mixed can only read recipes in local-graph; can read and change recipes in local-search.'
has "$said" "finder can't use local-graph; can only read recipes in local-search."
mixed=$(key_of mixed) finder=$(key_of finder)
kit up -d --wait local-graph local-search
expect 'mixed' "$(store 19875 recipes "$mixed") $(status 19875 collections/recipes "$mixed") $(store 19878 recipes "$mixed")" '403 200 202'
expect 'one tool only' "$(status 19875 collections/recipes "$finder") $(status 19878 collections/recipes "$finder")" '403 200'
for name in LOCAL_AI_APP_KEYS GRAPH_APP_KEYS SEARCH_APP_KEYS; do
  cp "$work/.env" "$work/right"
  sed -i "s/^LOCAL_AI_COLLECTION_KEYS=/$name=/" "$work/.env"
  kit config -q
  if printf '5\n' | kit run --rm -T apps >"$work/said" 2>&1; then fail "it accepted $name"; fi
  has "$(cat "$work/said")" "$name is now called ${name/APP/COLLECTION}"
  [[ $(cat "$work/said") != *"$mixed"* ]] || fail 'it showed a key'
  mv "$work/right" "$work/.env"
done
# The tools must not be left open by one.
sed -i 's/^LOCAL_AI_COLLECTION_KEYS=/LOCAL_AI_APP_KEYS=/' "$work/.env"
kit up -d local-graph
for _ in $(seq 30); do open=$(status 19875 collections '' || true); [ "$open" = 000 ] || break; sleep 1; done
[ "$open" != 200 ] || fail 'the old name leaves local-graph open'
sed -i 's/^LOCAL_AI_APP_KEYS=/LOCAL_AI_COLLECTION_KEYS=/' "$work/.env"

echo "== It changes nothing when told not to, or stopped, or if the file isn't right"
before=$(sha256sum <"$work/.env")
helper 1 other yes notes '' no 5 >/dev/null
helper 1 other yes notes >/dev/null
has "$(helper 1 'two words' 'a/b' recipes '' 2 9 '' 4 '' 7 5)" "There's no such app"
has "$(helper 1 other yes 'a/b' notes '*x' '' no 5)" "can't be a collection's name"
expect 'nothing changed' "$(sha256sum <"$work/.env")" "$before"
settings "LOCAL_AI_COLLECTION_KEYS='" 'recipes hush-key' "'" >"$work/.env"
# Compose still starts, as this is only wrong for the tools.
if printf '5\n' | kit run --rm -T apps >"$work/said" 2>&1; then fail 'it accepted a line without collections'; fi
has "$(cat "$work/said")" "Line 1 of LOCAL_AI_COLLECTION_KEYS in .env isn't right"
[[ $(cat "$work/said") != *hush* ]] || fail 'it showed a key'

echo "== It keeps comments, Windows line ends and other settings, and works without .env"
settings 'LOCAL_AI_API_KEY=mine # really' "LOCAL_AI_COLLECTION_KEYS='" '# Kitchen' 'recipes k1 recipes:write' "'" SPEAK_VOICE=edwin | sed 's/$/\r/' >"$work/.env"
said=$(helper 1 work yes '*' '' yes 5)
has "$(cat "$work/.env")" "LOCAL_AI_COLLECTION_KEYS='"
[[ $said != *'needed no key'* ]] || fail 'it offered a main key when there is one'
expect 'no line without a Windows end' "$(grep -vc $'\r$' "$work/.env" || true)" 0
has "$(tr -d '\r' <"$work/.env")" $'# Kitchen\nrecipes  k1  recipes:write\nwork  '
has "$(tr -d '\r' <"$work/.env")" $':write\n\'\nSPEAK_VOICE=edwin'
helper 4 1 yes 4 1 yes 5 >/dev/null
[[ $(cat "$work/.env") != *_KEYS=* ]] || fail 'the empty list is still there'
rm "$work/.env"
export LOCAL_AI_NETWORK="$id" GRAPH_PORT=19875 SEARCH_PORT=19878 EMBED_PORT=19877
helper 1 recipes yes recipes '' yes yes 5 >/dev/null
expect 'a new file is private' "$(stat -c %a "$work/.env")" 600
expect 'it belongs to you' "$(stat -c %u "$work/.env")" "$(id -u)"
kit config --quiet

echo "All tests passed"
