const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

function runWorker(mailStatus, telegramStatus, heldLock) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'minhlab-worker-test-'));
  try {
    fs.mkdirSync(path.join(root, 'deploy'));
    fs.mkdirSync(path.join(root, 'bin'));
    const source = fs.readFileSync(path.join(__dirname, '../../deploy/worker.sh'), 'utf8');
    fs.writeFileSync(path.join(root, 'deploy/worker.sh'), source.replaceAll('/var/lock/', `${root}/`));
    fs.writeFileSync(path.join(root, 'bin/flock'), `#!/bin/sh
if [ -n "$MINHLAB_WORKER_TEST_HELD_LOCK" ] && [ -f "$MINHLAB_WORKER_TEST_HELD_LOCK" ]; then exit 1; fi
exit 0
`, {mode: 0o700});
    fs.writeFileSync(path.join(root, 'bin/docker'), `#!/bin/bash
for command in "$@"; do
  case "$command" in
    mail:deliver) printf '%s\\n' "$command" >> "$MINHLAB_WORKER_TEST_LOG"; exit "$MINHLAB_WORKER_TEST_MAIL_STATUS" ;;
    telegram:deliver) printf '%s\\n' "$command" >> "$MINHLAB_WORKER_TEST_LOG"; exit "$MINHLAB_WORKER_TEST_TELEGRAM_STATUS" ;;
  esac
done
exit 99
`, {mode: 0o700});
    const log = path.join(root, 'calls.log');
    const result = spawnSync('bash', [path.join(root, 'deploy/worker.sh'), 'notifications'], {
      encoding: 'utf8', env: {...process.env, PATH: path.join(root, 'bin')+path.delimiter+process.env.PATH,
        MINHLAB_WORKER_TEST_LOG: log, MINHLAB_WORKER_TEST_MAIL_STATUS: String(mailStatus),
        MINHLAB_WORKER_TEST_TELEGRAM_STATUS: String(telegramStatus),
        MINHLAB_WORKER_TEST_HELD_LOCK: heldLock ? path.join(root, `minhlab-${heldLock}.lock`) : ''},
    });
    assert.ifError(result.error);
    return {status: result.status, calls: fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : [], stderr: result.stderr};
  } finally {fs.rmSync(root, {recursive: true, force: true});}
}

test('failed mail delivery cannot prevent Telegram delivery', () => {
  const result = runWorker(1, 0);
  assert.deepEqual(result.calls, ['telegram:deliver', 'mail:deliver']);
  assert.equal(result.status, 1);
});

test('failed Telegram delivery is reported after mail succeeds', () => {
  const result = runWorker(0, 1);
  assert.deepEqual(result.calls, ['telegram:deliver', 'mail:deliver']);
  assert.equal(result.status, 1);
});

test('notification worker succeeds only when both channels succeed', () => {
  assert.equal(runWorker(0, 0).status, 0);
  const result = runWorker(1, 1);
  assert.deepEqual(result.calls, ['telegram:deliver', 'mail:deliver']);
  assert.equal(result.status, 1);
});

test('file maintenance cannot block notifications, while duplicate notification workers still skip', () => {
  assert.deepEqual(runWorker(0, 0, 'maintenance').calls, ['telegram:deliver', 'mail:deliver']);
  const duplicate = runWorker(0, 0, 'notifications');
  assert.equal(duplicate.status, 0);
  assert.deepEqual(duplicate.calls, []);
  assert.match(duplicate.stderr, /Bỏ qua lượt notifications/);
});
