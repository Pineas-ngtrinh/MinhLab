#!/usr/bin/env bash
# Pull into a NEW local database. Existing local data and VPS services stay intact.
set -euo pipefail
umask 077
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
remote="${MINHLAB_VPS_REMOTE:?Set MINHLAB_VPS_REMOTE to user@host before copying VPS data}"
port="${MINHLAB_VPS_PORT:-22}"
for bin in ssh scp node tar shasum; do command -v "$bin" >/dev/null || { echo "Thiếu $bin." >&2; exit 1; }; done
PG_BIN=''
if command -v pg_restore >/dev/null 2>&1; then PG_BIN="$(dirname "$(command -v pg_restore)")"; fi
for candidate in /opt/homebrew/opt/postgresql@18/bin /usr/local/opt/postgresql@18/bin; do
  if [[ -z "$PG_BIN" && -x "$candidate/pg_restore" ]]; then PG_BIN="$candidate"; break; fi
done
if [[ -z "$PG_BIN" ]]; then PG_BIN="$(dirname "$(command -v pg_restore)")"; fi
"$PG_BIN/pg_isready" -h 127.0.0.1 -p 5433 -U minhlab_dev >/dev/null || { echo 'Chạy npm run db:start trước.' >&2; exit 1; }
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
folder="$ROOT/.local/vps-pull/$stamp"
remote_folder="/tmp/minhlab-local-copy-$stamp"
db="minhlab_vps_$(date -u +%Y%m%d_%H%M%S)"
key="${MINHLAB_VPS_SSH_KEY:-$HOME/.ssh/minhlab_vps_ed25519}"
ssh_args=(-p "$port" -i "$key" -o ConnectTimeout=15)
mkdir -p "$folder"
"$PG_BIN/pg_dump" -h 127.0.0.1 -p 5433 -U minhlab_dev -d minhlab -Fc -f "$folder/local-before.dump"
echo 'Đã backup local. Đang lấy bản sao VPS; SSH/sudo có thể yêu cầu bạn nhập trực tiếp mật khẩu.'
# No credential file is downloaded. Output archives are owned by the SSH user.
remote_script="$(cat <<REMOTE
set -euo pipefail
umask 077
cd /srv/minhlab/current
mkdir '$remote_folder'
sudo -v
dc() { sudo -n docker compose --env-file deploy/.env.compose -f compose.yaml "\$@"; }
dc exec -T db pg_dump -U minhlab_owner -d minhlab -Fc > '$remote_folder/database.dump'
dc exec -T web tar -C /var/lib/minhlab/private-files -cf - . > '$remote_folder/private-files.tar'
dc exec -T web tar -C /var/lib/minhlab/purge-journal -cf - . > '$remote_folder/purge-journal.tar'
sudo -n tar --exclude='.deployed' --exclude='.env*' --exclude='node_modules' --exclude='.next' --exclude='.git' --exclude='.local' --exclude='training_lab' -czf '$remote_folder/source-reference.tar.gz' .
cd '$remote_folder'
sha256sum database.dump private-files.tar purge-journal.tar source-reference.tar.gz > SHA256SUMS
echo 'Đã tạo bản sao; web và workers VPS vẫn chạy bình thường.'
REMOTE
)"
# Quote the complete fixed remote script as ONE bash argument.
printf -v remote_command 'bash -c %q' "$remote_script"
ssh -t "${ssh_args[@]}" "$remote" "$remote_command"
scp -P "$port" -i "$key" -o ConnectTimeout=15 \
  "$remote:$remote_folder/database.dump" \
  "$remote:$remote_folder/private-files.tar" \
  "$remote:$remote_folder/purge-journal.tar" \
  "$remote:$remote_folder/source-reference.tar.gz" \
  "$remote:$remote_folder/SHA256SUMS" "$folder/"
(cd "$folder" && shasum -a 256 -c SHA256SUMS)
"$PG_BIN/pg_restore" --list "$folder/database.dump" > "$folder/database-contents.txt"
"$PG_BIN/createdb" -h 127.0.0.1 -p 5433 -U minhlab_dev "$db"
"$PG_BIN/pg_restore" -h 127.0.0.1 -p 5433 -U minhlab_dev -d "$db" \
  --no-owner --no-privileges --single-transaction --exit-on-error "$folder/database.dump"
export MINHLAB_ENV_FROM_PROCESS=true
export DATABASE_URL="postgresql://minhlab_dev@127.0.0.1:5433/$db"
export MIGRATION_DATABASE_URL="$DATABASE_URL"
node scripts/database/db-migrate.cjs
# Apply this project's existing least-privilege grants to the new DB only.
export PULL_RESULT="$folder/result.json"
node - <<'JS'
const {createPool}=require('./scripts/lib/database.cjs');
(async()=>{const pool=createPool();const c=await pool.connect();try{
 const role=await c.query("SELECT 1 FROM pg_roles WHERE rolname='minhlab_app' AND rolcanlogin AND NOT rolsuper");
 if(!role.rowCount)throw new Error('Cần role minhlab_app LOGIN hạn quyền đã có ở local. Không đổi role/mật khẩu tự động.');
 await c.query('BEGIN');await require('./scripts/lib/grant-runtime.cjs').grantRuntimePrivileges(c);await c.query('COMMIT');
 const products=await c.query('SELECT product_code,name,publication_status,compliance_status FROM products ORDER BY sort_order,created_at,id');
 const counts=await c.query("SELECT count(*)::int AS total,count(*) FILTER (WHERE created_at >= '2026-11-20T00:00:00+07:00')::int AS recent FROM orders");
 const fs=require('node:fs');fs.writeFileSync(process.env.PULL_RESULT,JSON.stringify({database:new URL(process.env.DATABASE_URL).pathname.slice(1),products:products.rows,orders:counts.rows[0],privateFilesEnabled:false},null,2)+'\n',{mode:0o600});
 console.log(`Đã phục hồi ${products.rowCount} sản phẩm; ${counts.rows[0].recent}/${counts.rows[0].total} đơn từ ngày 20.`);
}finally{c.release();await pool.end();}})().catch(e=>{console.error(e.message);process.exitCode=1;});
JS

cat > "$folder/start-local.sh" <<LAUNCH
#!/usr/bin/env bash
set -euo pipefail
cd "$ROOT"
export DATABASE_URL="postgresql://minhlab_app@127.0.0.1:5433/$db"
export MIGRATION_DATABASE_URL=''
export NEXT_PUBLIC_SITE_URL='http://localhost:3000'
export RESEND_API_KEY='' EMAIL_FROM='' TELEGRAM_BOT_TOKEN='' TELEGRAM_WEBHOOK_SECRET=''
export MINHLAB_ADMIN_EMAIL='' MINHLAB_ADMIN_PASSWORD=''
export CLOUDINARY_API_SECRET=''
export MINHLAB_PRODUCTION_AGENT_ENABLED=false MINHLAB_PRODUCTION_AGENT_METADATA_AUTHORIZED=false
export MINHLAB_PRODUCTION_WORKER_ENABLED=false MINHLAB_PRIVATE_FILES_ENABLED=false
export MINHLAB_PRODUCTION_ORDERS_SINCE='2026-11-20T00:00:00+07:00'
exec npm run dev -- -p 3000
LAUNCH
chmod 700 "$folder/start-local.sh"
printf '%s\n' "$folder" > "$ROOT/.local/vps-pull/latest-path.txt"
printf '\nĐã tải và phục hồi vào database mới: %s\n' "$db"
printf 'Database minhlab hiện tại và code local được giữ nguyên.\n'
printf 'Dừng dev server cũ bằng Ctrl+C rồi chạy:\nbash "%s/start-local.sh"\n' "$folder"
printf 'File riêng và purge journal đang giữ dạng archive; chưa bật phục vụ file cho tới khi đối chiếu retention.\n'
printf 'Bản sao tạm trên VPS: %s (chưa xóa).\n' "$remote_folder"
