#!/usr/bin/env bash
set -Eeuo pipefail

repo_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
temp_dir=$(mktemp -d)
trap 'rm -rf -- "$temp_dir"' EXIT
mkdir -p "$temp_dir/bin"
cat > "$temp_dir/bin/docker" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
args=" $* "
if [[ $args == *" config -q "* ]]; then exit 0; fi
if [[ $args == *" exec -T single-postgres "* ]]; then
  printf 'CREATE DATABASE knowtrace_workflow;\nCREATE DATABASE go_user_system;\n'
  if [[ ${FAIL_DUMP:-0} == 1 ]]; then exit 37; fi
  exit 0
fi
if [[ $args == *" images --format json "* ]]; then
  printf '[{"Repository":"knowtrace-test"}]\n'
  exit 0
fi
if [[ ${1:-} == image && ${2:-} == inspect ]]; then exit 0; fi
if [[ ${1:-} == save ]]; then printf 'mock-image-archive'; exit 0; fi
if [[ $args == *" build app auth "* || $args == *" up -d "* || $args == *" ps -a "* ]]; then exit 0; fi
echo "Unexpected docker call: $*" >&2
exit 99
MOCK
chmod +x "$temp_dir/bin/docker"
export PATH="$temp_dir/bin:$PATH"
export KNOWTRACE_ENV_FILE="$temp_dir/env"
export KNOWTRACE_STATE_DIR="$temp_dir/state"
export KNOWTRACE_BACKUP_DIR="$temp_dir/backups"

if bash "$repo_dir/scripts/self-host.sh" install; then
  echo 'Install without administrator credentials was accepted' >&2
  exit 1
fi
[[ ! -e $KNOWTRACE_ENV_FILE ]]

KNOWTRACE_ADMIN_USERNAME=test-admin \
KNOWTRACE_ADMIN_PASSWORD=test-only-password \
  bash "$repo_dir/scripts/self-host.sh" install
[[ $(stat -c '%a' "$KNOWTRACE_ENV_FILE") == 600 ]]
grep -qx 'AUTH_REGISTRATION_ENABLED=false' "$KNOWTRACE_ENV_FILE"
grep -qx 'KNOWTRACE_HOST=127.0.0.1' "$KNOWTRACE_ENV_FILE"

bash "$repo_dir/scripts/self-host.sh" backup
backups=("$temp_dir"/backups/*)
[[ ${#backups[@]} == 1 ]]
(cd "${backups[0]}"; sha256sum -c SHA256SUMS >/dev/null)
printf 'corruption' >> "${backups[0]}/database.sql.gz"
if (cd "${backups[0]}"; sha256sum -c SHA256SUMS >/dev/null 2>&1); then
  echo 'Corrupt backup accepted' >&2
  exit 1
fi

if FAIL_DUMP=1 bash "$repo_dir/scripts/self-host.sh" backup; then
  echo 'Failed database dump reported success' >&2
  exit 1
fi
backups=("$temp_dir"/backups/*)
[[ ${#backups[@]} == 1 ]]

if bash "$repo_dir/scripts/self-host.sh" rollback; then
  echo 'Missing rollback target accepted' >&2
  exit 1
fi
if bash "$repo_dir/scripts/self-host.sh" rollback example.invalid/app:latest; then
  echo 'Unversioned rollback image accepted' >&2
  exit 1
fi
if KNOWTRACE_ENV_FILE="$temp_dir/missing" bash "$repo_dir/scripts/self-host.sh" start; then
  echo 'Missing environment file accepted' >&2
  exit 1
fi

bash "$repo_dir/scripts/export-offline-images.sh" "$temp_dir/offline"
(cd "$temp_dir/offline"; sha256sum -c SHA256SUMS >/dev/null)
[[ -x $temp_dir/offline/load-images.sh ]]
grep -qx 'knowtrace-workflow-app:lite' "$temp_dir/offline/images.txt"

echo 'Self-host positive and negative checks passed'
