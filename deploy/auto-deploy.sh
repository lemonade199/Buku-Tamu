#!/usr/bin/env bash
# Deploy otomatis di server: ambil versi terbaru dari GitHub, tapi hanya kalau CI-nya lulus.
# Dijalankan oleh cron setiap beberapa menit (lihat deploy/README.md).
# Server yang mengambil sendiri, jadi GitHub tidak perlu kunci SSH dan port SSH tidak perlu dibuka ke internet.
set -euo pipefail

cd "$(dirname "$0")/.."

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }

BRANCH="main"
REPO="$(git remote get-url origin | sed -E 's#(git@github.com:|https://github.com/)##; s#\.git$##')"

git fetch --quiet origin "$BRANCH"
LOCAL="$(git rev-parse HEAD)"
REMOTE="$(git rev-parse "origin/$BRANCH")"

if [ "$LOCAL" = "$REMOTE" ]; then
  exit 0
fi

# Hasil CI untuk commit terbaru: success, failure, atau belum selesai (kosong).
AUTH_HEADER=()
if [ -n "${GITHUB_TOKEN:-}" ]; then
  AUTH_HEADER=(-H "Authorization: Bearer $GITHUB_TOKEN")
fi
CONCLUSION="$(
  curl -fsS "${AUTH_HEADER[@]}" -H "Accept: application/vnd.github+json" \
    "https://api.github.com/repos/$REPO/actions/runs?head_sha=$REMOTE&event=push&per_page=10" |
  python3 -c '
import json, sys
runs = [r for r in json.load(sys.stdin).get("workflow_runs", []) if r.get("name") == "CI"]
print(runs[0].get("conclusion") or "" if runs else "")
'
)"

case "$CONCLUSION" in
  success)
    log "CI lulus untuk ${REMOTE:0:7}. Memperbarui dari ${LOCAL:0:7}..."
    git merge --ff-only --quiet "origin/$BRANCH"
    docker compose up -d --build
    docker image prune -f >/dev/null
    log "Selesai. Server sekarang di ${REMOTE:0:7}."
    ;;
  "")
    # CI belum selesai atau belum ada; coba lagi di putaran berikutnya.
    exit 0
    ;;
  *)
    # Catat sekali saja per commit, supaya log tidak penuh setiap 5 menit.
    MARK=".git/ci-gagal-terakhir"
    if [ "$(cat "$MARK" 2>/dev/null)" != "$REMOTE" ]; then
      log "CI untuk ${REMOTE:0:7} berstatus '$CONCLUSION'. Tidak di-deploy; server tetap di ${LOCAL:0:7}."
      echo "$REMOTE" > "$MARK"
    fi
    ;;
esac
