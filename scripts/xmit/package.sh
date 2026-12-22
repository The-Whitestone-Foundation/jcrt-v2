#!/usr/bin/env bash
# Turn a finished build in _site into the folder xmit serves, _xmit/jcrt.org.
# xmit ignores Netlify's _headers, _redirects and edge functions. Uploading _site by itself
# would drop the redirects, the versioned search files and the /oai endpoint.
set -euo pipefail
cd "$(dirname "$0")/../.."
site=_xmit/jcrt.org
python3 scripts/xmit/release.py
node scripts/xmit/jcrt.mjs
python3 scripts/xmit/fix-jcrt.py
python3 scripts/xmit/prepare.py "$site"
python3 scripts/xmit/route.py https://whitestone-oai-pmh.editor-jcrt.workers.dev "$site"
python3 -c 'import sys,tomllib; r=tomllib.load(open(sys.argv[1],"rb"))["redirects"]; assert len(r)>400, len(r); print(len(r), "redirects")' "$site/xmit.toml"
