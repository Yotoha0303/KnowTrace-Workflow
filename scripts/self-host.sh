#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

repo_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
project=${KNOWTRACE_PROJECT:-knowtrace-lite}
env_file=${KNOWTRACE_ENV_FILE:-"$repo_dir/.env.self-host"}
state_dir=${KNOWTRACE_STATE_DIR:-"$repo_dir/.self-host/$project"}
backup_dir=${KNOWTRACE_BACKUP_DIR:-"$repo_dir/backups/self-host"}
action=${1:-status}

[[ $project =~ ^[a-z0-9][a-z0-9_-]*$ ]] || { echo "Invalid project name" >&2; exit 2; }
case "$action" in
  install|start|stop|status|backup|rollback) ;;
  *) echo "Usage: $0 {install|start|stop|status|backup|rollback IMAGE}" >&2; exit 2 ;;
esac

command -v docker >/dev/null || { echo "Docker is required" >&2; exit 1; }
command -v flock >/dev/null || { echo "flock is required" >&2; exit 1; }

mkdir -p -- "$state_dir"
exec 9>"$state_dir/deploy.lock"
flock -n 9 || { echo "Another operation is running for $project" >&2; exit 1; }

if [[ $action == install && ! -e $env_file ]]; then
  : "${KNOWTRACE_ADMIN_USERNAME:?Set KNOWTRACE_ADMIN_USERNAME before install}"
  : "${KNOWTRACE_ADMIN_PASSWORD:?Set KNOWTRACE_ADMIN_PASSWORD before install}"
  command -v openssl >/dev/null || { echo "OpenSSL is required for secret generation" >&2; exit 1; }
  (
    set -o noclobber
    {
      printf 'KNOWTRACE_PROJECT=%s\n' "$project"
      printf 'KNOWTRACE_HOST=127.0.0.1\n'
      printf 'KNOWTRACE_PORT=3000\n'
      printf 'AUTH_BACKEND_PORT=8082\n'
      printf 'POSTGRES_HOST_PORT=15432\n'
      for key in POSTGRES_ROOT_PASSWORD POSTGRES_PASSWORD AUTH_DB_PASSWORD AUTH_JWT_SECRET REDIS_PASSWORD; do
        printf '%s=%s\n' "$key" "$(openssl rand -hex 32)"
      done
      printf 'KNOWTRACE_ADMIN_USERNAME=%s\n' "$KNOWTRACE_ADMIN_USERNAME"
      printf 'KNOWTRACE_ADMIN_PASSWORD=%s\n' "$KNOWTRACE_ADMIN_PASSWORD"
      printf 'AUTH_REGISTRATION_ENABLED=false\n'
      printf 'AUTH_COOKIE_SECURE=false\n'
      printf 'AUTH_PUBLIC_BASE_URL=http://localhost:3000\n'
      printf 'WORKFLOW_SINGLE_USER_MODE=false\n'
      printf 'KNOWTRACE_DEPLOYMENT_MODE=local\n'
      printf 'AI_DEFAULT_PROVIDER=mock\n'
      printf 'OPENAI_API_KEY=\n'
      printf 'DEEPSEEK_API_KEY=\n'
    } > "$env_file"
  )
  chmod 600 "$env_file"
  echo "Created private configuration: $env_file"
fi

[[ -f $env_file ]] || { echo "Missing configuration; run install first or set KNOWTRACE_ENV_FILE" >&2; exit 1; }

if [[ -z ${KNOWTRACE_APP_IMAGE:-} && -f $state_dir/app-image ]]; then
  KNOWTRACE_APP_IMAGE=$(cat -- "$state_dir/app-image")
  export KNOWTRACE_APP_IMAGE
fi

compose() {
  docker compose --project-name "$project" --env-file "$env_file" \
    -f "$repo_dir/compose.lite.yaml" "$@"
}
compose config -q

backup() (
  command -v gzip >/dev/null || { echo "gzip is required" >&2; exit 1; }
  command -v sha256sum >/dev/null || { echo "sha256sum is required" >&2; exit 1; }
  mkdir -p -- "$backup_dir"
  staging=$(mktemp -d "$backup_dir/.partial.XXXXXXXX")
  trap 'rm -rf -- "$staging"' EXIT

  compose exec -T single-postgres sh -ec \
    'PGPASSWORD="$POSTGRES_PASSWORD" exec pg_dumpall -U postgres --clean --if-exists' |
    gzip > "$staging/database.sql.gz"
  gzip -t "$staging/database.sql.gz"
  gzip -dc "$staging/database.sql.gz" | awk '
    /CREATE DATABASE knowtrace_workflow/ || /\\connect knowtrace_workflow/ { workflow=1 }
    /CREATE DATABASE go_user_system/ || /\\connect go_user_system/ { auth=1 }
    END { exit !(workflow && auth) }
  '

  compose images --format json > "$staging/images.json"
  printf 'project=%s\ncreated_at=%s\n' "$project" "$(date -u +%FT%TZ)" > "$staging/manifest.txt"
  (cd -- "$staging"; sha256sum database.sql.gz images.json manifest.txt > SHA256SUMS)
  destination="$backup_dir/$(date -u +%Y%m%dT%H%M%SZ)-${staging##*.}"
  mv -- "$staging" "$destination"
  trap - EXIT
  echo "Backup completed: $destination"
)

start() {
  compose up -d --wait --wait-timeout 180 single-postgres redis
  compose up -d --wait --wait-timeout 180 auth
  compose up -d --no-deps --wait --wait-timeout 180 app
}

case "$action" in
  install)
    compose build app auth
    start
    ;;
  start) start ;;
  stop) compose stop ;;
  status) compose ps -a ;;
  backup) backup ;;
  rollback)
    target=${2:-}
    [[ $target =~ ^[a-zA-Z0-9][a-zA-Z0-9._/:@-]+$ && ${target##*/} == *:* && $target != *:latest ]] || {
      echo "Provide a versioned image or digest: rollback IMAGE" >&2
      exit 2
    }
    container=$(compose ps -q app)
    [[ -n $container ]] || { echo "No running application to roll back" >&2; exit 1; }
    previous=$(docker inspect --format '{{.Config.Image}}' "$container")
    docker image inspect "$target" >/dev/null
    backup
    export KNOWTRACE_APP_IMAGE=$target
    if compose up -d --no-deps --wait --wait-timeout 180 app; then
      printf '%s\n' "$target" > "$state_dir/app-image.tmp"
      mv -- "$state_dir/app-image.tmp" "$state_dir/app-image"
      echo "Application rolled back to $target"
    else
      export KNOWTRACE_APP_IMAGE=$previous
      compose up -d --no-deps --wait --wait-timeout 180 app || true
      echo "Rollback failed; attempted to restore $previous" >&2
      exit 1
    fi
    ;;
esac
