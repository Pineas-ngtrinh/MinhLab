#!/usr/bin/env bash
set -euo pipefail
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PG_BIN="$(dirname "$(command -v initdb)")"
CHECK_PORT="${MINHLAB_AGENT_TEST_PORT:-55489}"
if [[ ! "$CHECK_PORT" =~ ^[0-9]{4,5}$ ]] || (( CHECK_PORT < 1024 || CHECK_PORT > 65535 )); then
  echo 'Cổng kiểm thử không hợp lệ.' >&2; exit 1
fi
if "$PG_BIN/pg_isready" -h 127.0.0.1 -p "$CHECK_PORT" >/dev/null 2>&1; then
  echo "Cổng $CHECK_PORT đã có PostgreSQL; từ chối dùng cụm đó." >&2; exit 1
fi
CHECK_CLUSTER="$(mktemp -d "${TMPDIR:-/tmp}/minhlab-agent-check.XXXXXX")"
CHECK_LOG_DIR="$PROJECT_ROOT/.local/agent-review"
mkdir -p "$CHECK_LOG_DIR"
chmod 700 "$CHECK_LOG_DIR" "$CHECK_CLUSTER"
cleanup() {
  if "$PG_BIN/pg_ctl" -D "$CHECK_CLUSTER/data" status >/dev/null 2>&1; then
    if ! "$PG_BIN/pg_ctl" -D "$CHECK_CLUSTER/data" -m fast -w stop >/dev/null; then
      echo "Chưa dừng được cụm kiểm thử, giữ thư mục: $CHECK_CLUSTER" >&2
      return
    fi
  fi
  rm -rf "$CHECK_CLUSTER"
}
trap cleanup EXIT
"$PG_BIN/initdb" -D "$CHECK_CLUSTER/data" -U minhlab_agent_test --auth-local=trust --auth-host=trust --encoding=UTF8 > "$CHECK_CLUSTER/init.log"
"$PG_BIN/pg_ctl" -D "$CHECK_CLUSTER/data" -l "$CHECK_CLUSTER/server.log" -o "-p $CHECK_PORT -h 127.0.0.1 -k $CHECK_CLUSTER" -w start
"$PG_BIN/psql" -X -h 127.0.0.1 -p "$CHECK_PORT" -U minhlab_agent_test -d postgres -v ON_ERROR_STOP=1 -c 'CREATE ROLE minhlab_app LOGIN;'
cd "$PROJECT_ROOT"
set +e
MINHLAB_ENV_FROM_PROCESS=true \
MINHLAB_TEST_DATABASE_DISPOSABLE=true \
TEST_DATABASE_URL="postgresql://minhlab_agent_test@127.0.0.1:$CHECK_PORT/postgres" \
TEST_RUNTIME_DATABASE_URL="postgresql://minhlab_app@127.0.0.1:$CHECK_PORT/postgres" \
MINHLAB_PRODUCTION_ORDERS_SINCE=1970-01-01T00:00:00Z \
MINHLAB_PRODUCTION_WORKER_ENABLED=false \
MINHLAB_PRODUCTION_AGENT_ENABLED=false \
npm run test:production > "$CHECK_LOG_DIR/isolated-integration.log" 2>&1
CHECK_RESULT=$?
set -e
chmod 600 "$CHECK_LOG_DIR/isolated-integration.log"
tail -n 20 "$CHECK_LOG_DIR/isolated-integration.log"
echo "Log: $CHECK_LOG_DIR/isolated-integration.log"
exit "$CHECK_RESULT"
