#!/bin/bash
# 사용법: scripts/bump-version.sh 10
# index.html 의 ?v= 와 sw.js 의 VERSION 을 함께 올립니다. (파일을 수정해 배포할 때마다 실행)
set -e
[ -z "$1" ] && { echo "사용법: $0 <버전 번호>"; exit 1; }
cd "$(dirname "$0")/.."
sed -i -E "s/\?v=[0-9]+/?v=$1/g" index.html
sed -i -E "s/^const VERSION = '[0-9]+';/const VERSION = '$1';/" sw.js
echo "버전 $1 로 갱신: index.html, sw.js"
grep -c "?v=$1" index.html | xargs echo "index.html 내 ?v=$1 개수:"
