#!/usr/bin/env bash
# 월세 세액공제 계산기 → GitHub Pages 배포 스크립트
# 전제: gh가 사용자의 GitHub 연결로 로그인돼 있고, 새 공개 저장소 생성 권한이 있어야 함.
set -euo pipefail

REPO_NAME="${REPO_NAME:-rent-tax-calculator}"
SRC_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "== 1. 인증 확인"
OWNER="$(gh api user --jq .login)"
echo "   owner: $OWNER"

echo "== 2. 저장소 생성 (공개)"
if gh repo view "$OWNER/$REPO_NAME" >/dev/null 2>&1; then
  echo "   이미 존재: $OWNER/$REPO_NAME (건너뜀)"
else
  gh repo create "$REPO_NAME" --public \
    --description "2026·2027 월세 세액공제 & 연말정산 간편 계산기 (single-page web tool)" \
    --homepage "https://$OWNER.github.io/$REPO_NAME/"
fi

echo "== 3. 커밋 푸시"
cd "$SRC_DIR"
git remote remove origin >/dev/null 2>&1 || true
git remote add origin "https://github.com/$OWNER/$REPO_NAME.git"
# gh가 자격증명을 주입하도록 gh를 credential helper로 사용
git config credential.helper "!gh auth git-credential"
git push -u origin main

echo "== 4. GitHub Pages 활성화 (main /)"
if gh api "repos/$OWNER/$REPO_NAME/pages" >/dev/null 2>&1; then
  echo "   이미 활성화됨"
else
  gh api -X POST "repos/$OWNER/$REPO_NAME/pages" \
    -f "source[branch]=main" -f "source[path]=/" >/dev/null
  echo "   활성화 요청 완료"
fi

echo "== 5. 빌드 상태 대기"
for i in $(seq 1 30); do
  STATUS="$(gh api "repos/$OWNER/$REPO_NAME/pages" --jq '.status' 2>/dev/null || echo unknown)"
  echo "   [$i] status=$STATUS"
  [ "$STATUS" = "built" ] && break
  sleep 10
done

URL="https://$OWNER.github.io/$REPO_NAME/"
echo "== 6. 라이브 확인: $URL"
for i in $(seq 1 12); do
  CODE="$(curl -s -o /dev/null -w '%{http_code}' -L "$URL")"
  echo "   [$i] HTTP $CODE"
  [ "$CODE" = "200" ] && break
  sleep 10
done
curl -s -L "$URL" | grep -o '<title>[^<]*</title>' || true
echo "DONE $URL"
