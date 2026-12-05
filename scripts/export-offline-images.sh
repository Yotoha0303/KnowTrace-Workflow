#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

output_dir=${1:-"./dist/offline-images"}
archive_name=${KNOWTRACE_OFFLINE_ARCHIVE:-knowtrace-images.tar.gz}
[[ $archive_name != */* && $archive_name == *.tar.gz ]] || {
  echo "KNOWTRACE_OFFLINE_ARCHIVE must be a .tar.gz file name" >&2
  exit 2
}
command -v docker >/dev/null || { echo "Docker is required" >&2; exit 1; }
command -v gzip >/dev/null || { echo "gzip is required" >&2; exit 1; }
command -v sha256sum >/dev/null || { echo "sha256sum is required" >&2; exit 1; }

images=(
  "${POSTGRES_IMAGE:-postgres:18-alpine}"
  "${REDIS_IMAGE:-redis:7.4-alpine}"
  "${KNOWTRACE_AUTH_IMAGE:-knowtrace-workflow-auth:lite}"
  "${KNOWTRACE_APP_IMAGE:-knowtrace-workflow-app:lite}"
)

mkdir -p -- "$output_dir"
for image in "${images[@]}"; do
  docker image inspect "$image" >/dev/null
done

archive_tmp="$output_dir/.${archive_name}.tmp"
trap 'rm -f -- "$archive_tmp"' EXIT
docker save "${images[@]}" | gzip > "$archive_tmp"
gzip -t "$archive_tmp"
mv -- "$archive_tmp" "$output_dir/$archive_name"
trap - EXIT

printf '%s\n' "${images[@]}" > "$output_dir/images.txt"
cat > "$output_dir/load-images.sh" <<'LOAD'
#!/usr/bin/env bash
set -Eeuo pipefail
archive=${1:-"knowtrace-images.tar.gz"}
[[ -f $archive ]] || { echo "Image archive not found: $archive" >&2; exit 1; }
gzip -dc "$archive" | docker load
echo "Offline images loaded."
LOAD
chmod +x "$output_dir/load-images.sh"
(cd -- "$output_dir"; sha256sum "$archive_name" images.txt load-images.sh > SHA256SUMS)
echo "Offline image bundle written to $output_dir"
