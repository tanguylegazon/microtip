#!/usr/bin/env bash
set -euo pipefail

mode=${1:?Usage: prepare-release.sh check|draft SOURCE_COMMIT [DIRECTORY]}
source_commit=${2:?Missing source commit}
tag=${GITHUB_REF_NAME:?Missing version tag}
repository=${GITHUB_REPOSITORY:?Missing repository}
[[ "${GITHUB_ACTIONS:-}" == true && "${GITHUB_REF:-}" == "refs/tags/$tag" ]]
[[ "${GITHUB_EVENT_NAME:-}" == push ]]
[[ "$tag" =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]
[[ "$source_commit" =~ ^([0-9a-f]{40}|[0-9a-f]{64})$ && "$(git rev-parse HEAD)" == "$source_commit" ]]

# A stable version must identify the exact signed and tested main commit.
[[ "$(git ls-remote --exit-code origin refs/heads/main)" == "$source_commit"$'\trefs/heads/main' ]]
tag_refs=$(git ls-remote --exit-code origin "refs/tags/$tag" "refs/tags/$tag^{}")
if [[ "$tag_refs" != "$source_commit"$'\t'"refs/tags/$tag" ]]; then
    [[ "$tag_refs" == *$'\n'"$source_commit"$'\t'"refs/tags/$tag^{}" ]]
fi
gh api --method GET "repos/$repository/commits/$source_commit" |
    jq -e --arg sha "$source_commit" '.sha == $sha and .commit.verification.verified and .commit.verification.reason == "valid"'
# Use the repository-owned Quality workflow to verify the exact source commit.
gh api --method GET "repos/$repository/actions/workflows/quality.yaml/runs?head_sha=$source_commit&event=push&status=success" |
    jq -e --arg sha "$source_commit" --arg repo "$repository" \
        'any(.workflow_runs[]; .head_sha == $sha and .head_branch == "main" and .event == "push" and .conclusion == "success" and .repository.full_name == $repo and .head_repository.full_name == $repo)'

case "$mode" in
    check)
        [[ $# == 2 ]]
        ;;
    draft)
        [[ $# == 3 ]]
        directory=$3
        bash tools/scripts/release-artifact.sh verify "$directory"
        cmp LICENSE "$directory/LICENSE"

        # Publication of the draft is a separate maintainer decision. Verify the
        # repository's immutable-release setting before publishing manually.
        gh release create "$tag" --repo "$repository" --verify-tag --draft \
            --title "$tag" --generate-notes \
            "$directory/LICENSE" "$directory/tooltip.min.css" "$directory/tooltip.min.js" \
            "$directory/microtip.tar.gz" "$directory/SHA256SUMS"

        release_id=$(gh release view "$tag" --repo "$repository" --json databaseId --jq '.databaseId')
        [[ "$release_id" =~ ^[0-9]+$ ]]
        metadata=$(gh api --method GET "repos/$repository/releases/$release_id")
        jq -e --arg tag "$tag" \
            '.tag_name == $tag and .draft and ([.assets[].name] | sort) == ["LICENSE","SHA256SUMS","microtip.tar.gz","tooltip.min.css","tooltip.min.js"]' \
            <<< "$metadata"
        for file in LICENSE tooltip.min.css tooltip.min.js microtip.tar.gz SHA256SUMS; do
            digest=$(sha256sum "$directory/$file")
            jq -e --arg name "$file" --arg digest "sha256:${digest%% *}" \
                'any(.assets[]; .name == $name and .digest == $digest)' <<< "$metadata"
        done
        ;;
    *)
        echo "Unknown release operation: $mode" >&2
        exit 1
        ;;
esac
