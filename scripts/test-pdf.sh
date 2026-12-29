#!/usr/bin/env bash
# Tests reading PDFs and Word files: the browser page, the example with local-search, then the kit's
# setting that shares Xberg between apps.
# It uses containers and storage of its own, which it removes afterwards, and downloads Xberg
# (228 MB) and about 145 MB of models. Usage: scripts/test-pdf.sh
set -euo pipefail
cd "$(dirname "$0")/.."

export PDF_PAGE_PORT=19873 LOCAL_AI_API_KEY=test-key
address="http://localhost:$PDF_PAGE_PORT"
files=$(mktemp -d)
page() { docker compose -p "local-ai-kit-pdf-page-test-$$" -f pdf/page/compose.yaml "$@"; }
example() { docker compose -p "local-ai-kit-pdf-test-$$" -f pdf/example/compose.yaml "$@"; }
id="local-ai-kit-documents-test-$$"
export LOCAL_AI_NETWORK="$id"
# In a folder of its own, as people download only this file.
kit() { docker compose -p "$id" -f "$files/kit/compose.yaml" "$@"; }
trap 'code=$?; [ $code = 0 ] || { page logs --tail 20; example logs --tail 20; kit --profile documents logs --tail 20; }; kit --profile documents down -v -t 5; page down -v -t 5; example down -v -t 5; rm -r "$files"; exit $code' EXIT
# Reads a file through the page, and prints the last thing it says.
read_file() { curl -fsS --max-time 300 "$address/read?name=$1&rescan=${2:-1}" --data-binary @"$files/$1" | tail -n 1; }
check() { jq -e "$1" <<<"$result" >/dev/null || { echo "Not true: $1"; echo "$result"; exit 1; }; }

cp pdf/test/sample.pdf pdf/test/sample.docx "$files"
mkdir "$files/kit"
cp compose.yaml "$files/kit"
head -c -30 pdf/test/sample.pdf >"$files/cut-short.pdf"
echo 'not a PDF' >"$files/broken.pdf"

echo "== The page gets ready by itself"
page up -d
for _ in $(seq 100); do
  status=$(curl -fsS "$address/status" || true)
  [[ "$status" == *'"ready":true'* ]] && break
  sleep 3
done
[[ "$status" == *'"ready":true'* ]] || { echo "Not ready: $status"; exit 1; }

echo "== The page's script has no mistakes that stop it running"
curl -fsS "$address/" | page exec -T page node -e '
  const html = require("node:fs").readFileSync(0, "utf8");
  new (require("node:vm").Script)(html.match(/<script>([^]*)<\/script>/)[1]);'

echo "== Other websites can't use it"
[ "$(curl -s -o /dev/null -w '%{http_code}' -H 'Origin: https://example.com' "$address/status")" = 403 ]
[ "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: example.com' "$address/status")" = 403 ]

echo "== A PDF: typed, scanned and sideways pages are all read, and the one with no text is reported"
result=$(read_file sample.pdf)
check '.pages | length == 5'
check '.pages[0].text | contains("450 pounds")'
check '.pages[1].text | contains("neighbour")'
check '.pages[3].text | contains("radiators")'
check '[.problems[].pages] == [[5]]'

echo "== Garbled hidden text in a scan is replaced, unless the second reading is off"
check '.pages[2].text | contains("nine hundred pounds") and (contains("dep0sjt") | not)'
result=$(read_file sample.pdf 0)
check '.pages[2].text | contains("dep0sjt")'

echo "== A Word file is read"
result=$(read_file sample.docx)
check '(.pages[0].text | contains("Tuesday")) and (.paragraphs | length == 2) and .problems == []'

echo "== A PDF that was cut short is reported, and a broken one gives an error"
result=$(read_file cut-short.pdf)
check '.problems[0].message | startswith("The end of the file is missing")'
result=$(read_file broken.pdf)
check ".error | startswith(\"Xberg couldn't read it\")"

echo "== The example makes them searchable, with a key"
page down -v -t 5
output=$(example run --rm -v "$files:/files:ro" app node /app/read.mjs "How much is the deposit?")
echo "$output"
grep -q 'broken.pdf: NOT READ' <<<"$output"
grep -q 'sample.pdf, page 3:' <<<"$output"

echo "== Run again, it removes the pages a file no longer has, and files that are gone, but keeps what it can't read"
stored() { example exec -T local-search node -e '
  fetch("http://localhost:9878/collections/files/documents/list", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer test-key" }, body: "{}" })
    .then(async (r) => console.log((await r.json()).documents.map(({ id }) => id).join(" ")));'; }
read_all() { example run --rm -v "$files:/files:ro" app; }
[ "$(stored)" = "cut-short.pdf#1 cut-short.pdf#2 cut-short.pdf#3 cut-short.pdf#4 sample.docx sample.pdf#1 sample.pdf#2 sample.pdf#3 sample.pdf#4" ] || { stored; exit 1; }
# The same PDF with only its first two pages. The spaces keep everything after them in its place.
LC_ALL=C sed -i 's|/Count 5 /Kids \[5 0 R 8 0 R 11 0 R 14 0 R 17 0 R\]|/Count 2 /Kids [5 0 R 8 0 R                     ]|' "$files/sample.pdf"
echo 'not a PDF' >"$files/cut-short.pdf"
rm "$files/sample.docx"
output=$(read_all)
grep -q 'sample.docx: no longer in the folder' <<<"$output"
[ "$(stored)" = "cut-short.pdf#1 cut-short.pdf#2 cut-short.pdf#3 cut-short.pdf#4 sample.pdf#1 sample.pdf#2" ] || { echo "$output"; stored; exit 1; }
rm "$files"/*.pdf
read_all
[ "$(stored | wc -w)" = 6 ]
cp pdf/test/sample.pdf pdf/test/sample.docx "$files"

echo "== The kit leaves Xberg out unless it's asked for"
example down -v -t 5
[ "$(kit config --services | grep -c xberg)" = 0 ]

echo "== With the setting, apps outside Docker can use it, but only with the key"
export COMPOSE_PROFILES=documents
kit up -d --wait xberg xberg-page
curl -fsS "$address/" | cmp - pdf/page/page.html # The copy inside compose.yaml.
for _ in $(seq 20); do curl -fsS "$address/status" | grep -q '"ready":true' && break; sleep 1; done
read_sample='const { read } = await import(process.argv[1]);
  const { readFileSync } = await import("node:fs");
  const result = await read("sample.pdf", readFileSync(process.argv[2]));
  if (!result.pages[2].content.includes("nine hundred pounds")) throw new Error("Not read");'
XBERG_URL="$address" XBERG_API_TOKEN=test-key node --input-type=module -e "$read_sample" "$PWD/pdf/xberg.mjs" "$files/sample.pdf"
[ "$(curl -s -o /dev/null -w '%{http_code}' -F files=@"$files/sample.docx" "$address/extract")" = 401 ]
[ "$(curl -s -o /dev/null -w '%{http_code}' -H 'Origin: https://example.com' -H 'Authorization: Bearer test-key' -F files=@"$files/sample.docx" "$address/extract")" = 403 ]

echo "== Containers from other projects can join its network, which has no way out to the internet"
docker run --rm --network "$id-xberg" -e XBERG_API_TOKEN=test-key -v "$PWD/pdf/xberg.mjs:/xberg.mjs:ro" -v "$files:/files:ro" \
  node:24-bookworm-slim node --input-type=module -e "$read_sample" /xberg.mjs /files/sample.pdf
if kit exec -T xberg curl -sS -m 5 -o /dev/null https://github.com; then echo "Xberg reached the internet"; exit 1; fi

echo "== It can be turned off again"
kit rm -sf xberg xberg-model xberg-page
[ -z "$(kit ps -aq)" ]

echo "All tests passed"
