#!/bin/bash
set -euo pipefail
umask 077
if [[ "$EUID" -ne 0 ]]; then
  echo 'Chạy: sudo bash /srv/minhlab/current/deploy/enable-notifications.sh' >&2
  exit 1
fi
cd "$(dirname "$0")/.."
[[ "$(pwd -P)" == "$(readlink -f /srv/minhlab/current)" ]] || { echo 'Chỉ cài từ release current đang chạy.' >&2; exit 1; }
timer=minhlab-notifications.timer
case "${1:-}" in
  '') units=(minhlab-worker@.service "$timer") ;;
  --refresh)
    systemctl is-active --quiet "$timer" || exit 0
    units=("$timer")
    if cmp -s "deploy/systemd/$timer" "/etc/systemd/system/$timer"; then
      systemctl list-timers --all "$timer" --no-pager
      exit 0
    fi ;;
  *) echo 'Dùng: enable-notifications.sh [--refresh]' >&2; exit 2 ;;
esac
test -s deploy/.env.compose
test -s deploy/.env.runtime
docker compose --env-file deploy/.env.compose -f compose.yaml config --quiet </dev/null
test -n "$(docker compose --env-file deploy/.env.compose -f compose.yaml ps -q web </dev/null)"
backup="/srv/minhlab/backups/notification-units-$(date +%Y%m%d-%H%M%S)-$$"
mkdir -p "$backup"
chmod 700 "$backup"
for unit in "${units[@]}"; do
  if [[ -f "/etc/systemd/system/$unit" ]]; then cp -p "/etc/systemd/system/$unit" "$backup/$unit"; fi
  install -m 644 "deploy/systemd/$unit" "/etc/systemd/system/$unit"
done
if [[ "${1:-}" == --refresh ]]; then
  if ! { systemctl daemon-reload && systemctl restart "$timer" && systemctl is-active --quiet "$timer"; }; then
    if [[ -f "$backup/$timer" ]]; then
      install -m 644 "$backup/$timer" "/etc/systemd/system/$timer"
    else
      rm -f "/etc/systemd/system/$timer"
    fi
    systemctl daemon-reload
    systemctl restart "$timer"
    echo 'Không nạp được lịch mới. Đã khôi phục lịch gửi trước đó.' >&2
    exit 1
  fi
  systemctl list-timers --all "$timer" --no-pager
  echo "NOTIFICATIONS_TIMER_UPDATED. Unit backup: $backup"
  exit 0
fi
systemctl daemon-reload
systemctl enable --now minhlab-notifications.timer
if ! systemctl start minhlab-worker@notifications.service; then
  journalctl -u minhlab-worker@notifications.service -n 40 --no-pager
  echo 'Lịch đã bật nhưng một trong hai kênh gửi báo lỗi; xem log phía trên.' >&2
  exit 1
fi
systemctl list-timers --all minhlab-notifications.timer --no-pager
echo "NOTIFICATIONS_TIMER_ENABLED. Unit backup: $backup"
