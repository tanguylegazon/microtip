#!/usr/bin/env bash
set -euo pipefail

mode=${1:?Usage: release-artifact.sh package|verify DIRECTORY}
directory=${2:?Missing artifact directory}
[[ $# == 2 ]]
files=(LICENSE tooltip.min.css tooltip.min.js)
archive=microtip.tar.gz

case "$mode" in
    package)
        mkdir "$directory"
        install -m 0644 "${files[@]}" "$directory"
        tar --sort=name --format=ustar --mtime=@0 --owner=0 --group=0 --numeric-owner \
            -C "$directory" -cf - "${files[@]}" | gzip -n > "$directory/$archive"
        (
            cd "$directory"
            sha256sum "${files[@]}" "$archive" > SHA256SUMS
        )
        ;;
    verify)
        ;;
    *)
        echo "Unknown artifact operation: $mode" >&2
        exit 1
        ;;
esac

# Reject missing, extra or non-regular entries before checking every digest.
mapfile -d '' -t entries < <(find "$directory" -mindepth 1 -maxdepth 1 -print0)
[[ ${#entries[@]} == 5 ]]
for file in "${files[@]}" "$archive" SHA256SUMS; do
    [[ -f "$directory/$file" && ! -L "$directory/$file" ]]
done
(
    cd "$directory"
    sha256sum "${files[@]}" "$archive" | cmp - SHA256SUMS
    tar -tzf "$archive" | cmp - <(printf '%s\n' "${files[@]}")
    for file in "${files[@]}"; do
        tar -xOzf "$archive" "$file" | cmp - "$file"
    done
)
