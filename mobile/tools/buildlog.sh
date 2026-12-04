#!/bin/sh
# Prints the failing part of an EAS build's log: tools/buildlog.sh <build-id>
# (EAS serves logs brotli-compressed; this decodes them and shows the lines around the first failure.)
set -e
cd "$(dirname "$0")/.."
OUT=${TMPDIR:-/tmp}/eas-$1.log
npx eas-cli@latest build:view "$1" --json 2>/dev/null | python3 -c "import sys,json;[print(u) for u in json.load(sys.stdin).get('logFiles',[])]" | while read -r u; do curl -s "$u"; done > "$OUT.raw"
uv run -q --with brotli python - "$OUT.raw" <<'PY'
import sys, json, re, brotli
raw = open(sys.argv[1], "rb").read()
try: txt = brotli.decompress(raw).decode("utf-8", "replace")
except Exception: txt = raw.decode("utf-8", "replace")
rows = []
for l in txt.splitlines():
    try: rows.append(str(json.loads(l).get("msg", "")))
    except Exception: rows.append(l)
pat = re.compile(r"What went wrong|FAILED|error:|^e: |❌|Could not|Execution failed|BUILD FAILED|\berror\b.*:|Undefined symbol|Pod|No such module")
hits = [i for i, m in enumerate(rows) if pat.search(m)]
print(len(rows), "lines,", len(hits), "matches")
shown = set()
for i in hits[:12]:
    for j in range(max(0, i - 2), min(len(rows), i + 6)):
        if j not in shown:
            shown.add(j); print(rows[j][:260])
    print("...")
PY
