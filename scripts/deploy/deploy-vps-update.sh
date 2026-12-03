#!/usr/bin/env bash
# Đẩy gói phát hành mới lên VPS an toàn: backup DB trước, giữ nguyên volume đơn thật, chạy migration và kiểm tra health.
set -euo pipefail
umask 077

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
REMOTE="${MINHLAB_VPS_REMOTE:?Set MINHLAB_VPS_REMOTE to user@host before deploying}"

for bin in ssh scp shasum; do
  command -v "$bin" >/dev/null || { echo "Thiếu lệnh $bin." >&2; exit 1; }
done

ARCHIVE="${1:-$(ls -t "$ROOT/.local/releases"/minhlab-*.tar.gz 2>/dev/null | head -n 1 || true)}"
if [[ -z "$ARCHIVE" || ! -f "$ARCHIVE" ]]; then
  echo "Chưa có gói phát hành; đang đóng gói mới bằng npm run deploy:package..."
  npm run deploy:package
  ARCHIVE="$(ls -t "$ROOT/.local/releases"/minhlab-*.tar.gz | head -n 1)"
fi

SHA_FILE="${ARCHIVE}.sha256"
[[ -f "$SHA_FILE" ]] || { echo "Thiếu file checksum: $SHA_FILE" >&2; exit 1; }

PORT="${MINHLAB_VPS_PORT:-22}"
KEY="${MINHLAB_VPS_SSH_KEY:-$HOME/.ssh/minhlab_vps_ed25519}"
COMPOSE_PROJECT_OVERRIDE="${MINHLAB_COMPOSE_PROJECT:-}"
if [[ -n "$COMPOSE_PROJECT_OVERRIDE" && ! "$COMPOSE_PROJECT_OVERRIDE" =~ ^[a-z0-9][a-z0-9_-]*$ ]]; then
  echo "MINHLAB_COMPOSE_PROJECT không hợp lệ: $COMPOSE_PROJECT_OVERRIDE" >&2
  exit 1
fi
ARCHIVE_NAME="$(basename "$ARCHIVE")"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

# Dùng chung 1 kết nối SSH (chỉ nhập passphrase đúng 1 lần) và giữ kết nối sống khi Docker build.
CTL_SOCKET="/tmp/minhlab-deploy-$$.sock"
SSH_OPTS=(-p "$PORT" -i "$KEY" -o ServerAliveInterval=30 -o ServerAliveCountMax=10 -o ControlMaster=auto -o "ControlPath=$CTL_SOCKET" -o ControlPersist=10m)
cleanup_ssh() { ssh -S "$CTL_SOCKET" -O exit "$REMOTE" >/dev/null 2>&1 || true; rm -f "$CTL_SOCKET"; }
trap cleanup_ssh EXIT

echo "Gói phát hành: $ARCHIVE_NAME"
echo "Đích VPS: $REMOTE (cổng $PORT)"
echo "Lưu ý: Chỉ cần nhập passphrase SSH 1 lần, sau đó nhập mật khẩu sudo của VPS."

# 1. Đẩy file nén và checksum lên VPS (bỏ qua upload nếu file giống hệt đã có sẵn).
ssh "${SSH_OPTS[@]}" "$REMOTE" "mkdir -p /srv/minhlab/releases /srv/minhlab/backups"
if ! ssh "${SSH_OPTS[@]}" "$REMOTE" "test -f '/srv/minhlab/releases/$ARCHIVE_NAME' && test -f '/srv/minhlab/releases/${ARCHIVE_NAME}.sha256'"; then
  scp -P "$PORT" -i "$KEY" -o "ControlPath=$CTL_SOCKET" "$ARCHIVE" "$SHA_FILE" "$REMOTE:/srv/minhlab/releases/"
else
  echo "Gói $ARCHIVE_NAME đã có sẵn trên VPS; dùng lại luôn."
fi

# 2. Chạy quy trình cập nhật an toàn trên VPS (không bao giờ dùng down -v).
remote_script="$(cat <<REMOTE
set -euo pipefail
umask 077

ARCHIVE_NAME='$ARCHIVE_NAME'
STAMP='$STAMP'
COMPOSE_PROJECT_OVERRIDE='$COMPOSE_PROJECT_OVERRIDE'
CURRENT_LINK="/srv/minhlab/current"
RELEASE_DIR="/srv/minhlab/releases/release-\$STAMP"
BACKUP_DUMP="/srv/minhlab/backups/pre-update-\$STAMP.dump"

cd /srv/minhlab/releases
sha256sum -c "\${ARCHIVE_NAME}.sha256"

# Xác nhận quyền sudo trước khi thao tác Docker và đọc file .env bảo vệ bởi root.
sudo -v

# Xác minh thư mục current của MinhLab trước khi tìm container DB.
for req in "\$CURRENT_LINK/compose.yaml" "\$CURRENT_LINK/deploy/.env.compose" "\$CURRENT_LINK/deploy/.env.runtime"; do
  if ! sudo test -f "\$req"; then
    echo "Thiếu tệp cấu hình đang chạy của MinhLab: \$req; dừng lại trước khi sao lưu/migration." >&2
    exit 1
  fi
done
CURRENT_DIR="\$(sudo readlink -f "\$CURRENT_LINK")"

# Chỉ chấp nhận container db thuộc project MinhLab đã xác minh và phải duy nhất (không dùng head -n 1).
is_minhlab_db() {
  local cid="\$1"
  local env_lines
  env_lines="\$(sudo docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "\$cid")"
  grep -qx 'POSTGRES_DB=minhlab' <<< "\$env_lines" && grep -qx 'POSTGRES_USER=minhlab_owner' <<< "\$env_lines"
}

DB_CANDIDATES=()
if [[ -n "\$COMPOSE_PROJECT_OVERRIDE" ]]; then
  while IFS= read -r cid; do
    [[ -n "\$cid" ]] && DB_CANDIDATES+=("\$cid")
  done < <(sudo docker ps --no-trunc --filter "label=com.docker.compose.project=\$COMPOSE_PROJECT_OVERRIDE" --filter 'label=com.docker.compose.service=db' -q)
else
  EXPECTED_PROJECT="\$(sudo docker compose --project-directory "\$CURRENT_DIR" --env-file "\$CURRENT_DIR/deploy/.env.compose" -f "\$CURRENT_DIR/compose.yaml" config | awk '/^name:/{print \$2; exit}')"
  while IFS= read -r cid; do
    [[ -z "\$cid" ]] && continue
    proj="\$(sudo docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' "\$cid")"
    workdir="\$(sudo docker inspect --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "\$cid")"
    if [[ ( -n "\$EXPECTED_PROJECT" && "\$proj" == "\$EXPECTED_PROJECT" ) || ( ( "\$workdir" == "/srv/minhlab" || "\$workdir" == /srv/minhlab/* ) && "\$(is_minhlab_db "\$cid" && echo yes || echo no)" == "yes" ) ]]; then
      DB_CANDIDATES+=("\$cid")
    fi
  done < <(sudo docker ps --no-trunc --filter 'label=com.docker.compose.service=db' -q)
fi

if [[ \${#DB_CANDIDATES[@]} -eq 0 ]]; then
  echo "Không tìm thấy container db MinhLab hợp lệ đang chạy; dừng lại trước khi sao lưu/migration. Có thể chỉ định MINHLAB_COMPOSE_PROJECT=<project>." >&2
  exit 1
fi
if [[ \${#DB_CANDIDATES[@]} -gt 1 ]]; then
  echo "Phát hiện \${#DB_CANDIDATES[@]} container db ứng viên (mơ hồ mục tiêu); dừng lại trước khi sao lưu/migration:" >&2
  for cid in "\${DB_CANDIDATES[@]}"; do
    proj="\$(sudo docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' "\$cid")"
    workdir="\$(sudo docker inspect --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "\$cid")"
    echo "  - cid=\$cid project=\$proj working_dir=\$workdir" >&2
  done
  echo "Hãy chỉ định rõ MINHLAB_COMPOSE_PROJECT=<tên-project> trước khi chạy lại." >&2
  exit 1
fi

DB_CID="\${DB_CANDIDATES[0]}"
PROJECT="\$(sudo docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' "\$DB_CID")"
if [[ -z "\$PROJECT" || ! "\$PROJECT" =~ ^[a-z0-9][a-z0-9_-]*\$ ]]; then
  echo "Không xác minh được tên Docker Compose project hợp lệ cho container \$DB_CID; dừng lại." >&2
  exit 1
fi
if ! is_minhlab_db "\$DB_CID"; then
  echo "Container \$DB_CID (project=\$PROJECT) không khớp POSTGRES_DB=minhlab và POSTGRES_USER=minhlab_owner; dừng lại trước khi sao lưu/migration." >&2
  exit 1
fi

# Đối chiếu chéo: docker compose -p "\$PROJECT" từ current phải trỏ tới đúng 1 container DB duy nhất trùng \$DB_CID.
COMPOSE_DB_IDS=()
while IFS= read -r cid; do
  [[ -n "\$cid" ]] && COMPOSE_DB_IDS+=("\$(sudo docker inspect --format '{{.Id}}' "\$cid")")
done < <(sudo docker compose -p "\$PROJECT" --project-directory "\$CURRENT_DIR" --env-file "\$CURRENT_DIR/deploy/.env.compose" -f "\$CURRENT_DIR/compose.yaml" ps --status running -q db)
if [[ \${#COMPOSE_DB_IDS[@]} -ne 1 || "\${COMPOSE_DB_IDS[0]}" != "\$DB_CID" ]]; then
  echo "Đối chiếu Docker Compose project '\$PROJECT' không khớp duy nhất container db \$DB_CID; dừng lại trước khi sao lưu/migration." >&2
  exit 1
fi
echo "Docker Compose project MinhLab đã xác minh: \$PROJECT (db=\$DB_CID)"

# Backup PostgreSQL trước khi chạy migration mới.
echo "Đang sao lưu PostgreSQL ra \$BACKUP_DUMP ..."
sudo docker exec "\$DB_CID" pg_dump -U minhlab_owner -d minhlab -Fc > "\$BACKUP_DUMP"
chmod 600 "\$BACKUP_DUMP"
echo "Đã sao lưu xong: \$(ls -lh "\$BACKUP_DUMP" | awk '{print \$5}')"

# Giải nén bản mới (ẩn cảnh báo xattr macOS) và dùng sudo chép lại file .env đang chạy.
mkdir -p "\$RELEASE_DIR"
tar --warning=no-unknown-keyword -xzf "/srv/minhlab/releases/\$ARCHIVE_NAME" -C "\$RELEASE_DIR"
sudo cp -p /srv/minhlab/current/deploy/.env.compose "\$RELEASE_DIR/deploy/.env.compose"
sudo cp -p /srv/minhlab/current/deploy/.env.runtime "\$RELEASE_DIR/deploy/.env.runtime"
if sudo test -f /srv/minhlab/current/deploy/.cleanup-enabled; then
  sudo cp -p /srv/minhlab/current/deploy/.cleanup-enabled "\$RELEASE_DIR/deploy/.cleanup-enabled"
fi
sudo chmod 600 "\$RELEASE_DIR/deploy/.env.compose" "\$RELEASE_DIR/deploy/.env.runtime"

# Build ảnh web mới trước khi đổi thư mục current (hạn chế downtime).
cd "\$RELEASE_DIR"
dc() { sudo docker compose -p "\$PROJECT" --env-file deploy/.env.compose -f compose.yaml "\$@"; }
dc config --quiet
echo "Đang build container web mới..."
dc build web

# Chạy migration cộng thêm (ví dụ 038) và cấp quyền runtime mà không chạm đơn cũ.
echo "Đang chạy migration và cấp quyền runtime..."
sudo docker compose -p "\$PROJECT" --env-file deploy/.env.compose -f compose.yaml -f deploy/compose.migrate.yaml run --rm -T web npm run db:migrate </dev/null
sudo docker compose -p "\$PROJECT" --env-file deploy/.env.compose -f compose.yaml -f deploy/compose.migrate.yaml run --rm -T web npm run db:grant-runtime </dev/null

# Hoán đổi thư mục current an toàn (giữ lại bản cũ trong backups để rollback nếu cần).
if sudo test -L /srv/minhlab/current; then
  sudo ln -sfn "\$RELEASE_DIR" /srv/minhlab/current
else
  sudo mv /srv/minhlab/current "/srv/minhlab/backups/code-before-\$STAMP"
  sudo ln -sfn "\$RELEASE_DIR" /srv/minhlab/current
fi

cd /srv/minhlab/current
dc up -d web
sleep 3
curl --fail --silent --show-error http://127.0.0.1:3000/api/health
echo ""
echo "Cập nhật VPS hoàn tất! Dữ liệu DB & đơn thật được giữ nguyên 100%."
REMOTE
)"

printf -v remote_command 'bash -c %q' "$remote_script"
ssh -t "${SSH_OPTS[@]}" "$REMOTE" "$remote_command"
