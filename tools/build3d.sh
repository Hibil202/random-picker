#!/bin/sh
# 3D 화면(src/js3d/race3d.src.js)을 three.js 와 묶어 src/js/race3d.js 로 만듦. 고친 뒤 한 번 실행하고 python3 build.py
set -e
D=$(mktemp -d); cd "$D"
npm init -y >/dev/null; npm i three@0.170.0 esbuild@0.24.0 >/dev/null 2>&1
cp "$(dirname "$0")/../src/js3d/race3d.src.js" e.js 2>/dev/null || cp "$OLDPWD/src/js3d/race3d.src.js" e.js
npx esbuild e.js --bundle --minify --format=iife --global-name=GollaRace3D --legal-comments=none --outfile=out.js
