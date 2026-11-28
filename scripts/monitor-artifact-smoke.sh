#!/usr/bin/env bash
set -euo pipefail
[[ "${CI:-}" == true && "${IEVENTPLUX_ISOLATED_MONITOR_TEST:-}" == yes ]] || exit 2
node -e 'const u=new URL(process.env.DATABASE_URL);if(u.hostname!=="localhost"||u.pathname!=="/ieventplux_monitor_ci")process.exit(2)'
archive=$(realpath "$1")
scratch=$(mktemp -d)
export IEVENTPLUX_MONITOR_FIXTURE_DOWN_FILE="$scratch/worker-down"
export APP_URL=http://127.0.0.1:17890 WORKER_PORT=17891 REALTIME_PORT=17892
bun scripts/monitor-artifact-fixture.ts &
fixture=$!
trap 'kill "$fixture" 2>/dev/null || true; wait "$fixture" 2>/dev/null || true' EXIT
for i in $(seq 1 30); do if curl -fsS http://127.0.0.1:17891/health >/dev/null 2>&1; then break; fi; sleep 1; done
curl -fsS http://127.0.0.1:17891/health >/dev/null
mkdir "$scratch/runtime"
tar -xzf "$archive" -C "$scratch/runtime"
(cd "$scratch/runtime" && bun monitor.mjs --once)
touch "$IEVENTPLUX_MONITOR_FIXTURE_DOWN_FILE"
for i in 1 2; do
  rc=0; (cd "$scratch/runtime" && bun monitor.mjs --once) || rc=$?
  test "$rc" = 1
 done
mv "$IEVENTPLUX_MONITOR_FIXTURE_DOWN_FILE" "$scratch/worker-recovered"
(cd "$scratch/runtime" && bun monitor.mjs --once)
psql -Xq -v ON_ERROR_STOP=1 -d "$DATABASE_URL" <<'SQL'
DO $$ BEGIN
 IF (SELECT count(*) FROM "OpsCheck")<>16 THEN RAISE EXCEPTION 'Expected four cycles of four durable probes'; END IF;
 IF (SELECT count(*) FROM "OpsCheck" WHERE target='worker' AND status='DOWN')<>2 THEN RAISE EXCEPTION 'Expected two failed worker probes'; END IF;
 IF (SELECT count(*) FROM "OpsAlert")<>1 OR (SELECT count(*) FROM "OpsAlert" WHERE target='worker' AND status='RESOLVED' AND "resolvedAt" IS NOT NULL AND "checksWhileOpen"=1)<>1 THEN RAISE EXCEPTION 'Expected one deduplicated and recovered alert'; END IF;
END $$;
SQL
echo MONITOR_EXTRACTED_RUNTIME_ALERT_RECOVERY_PASS
