#!/bin/sh
# Waits for the jobs of "Test" that hold a merge and a release, all but macOS: GitHub may keep those waiting for hours.
#   .github/wait.sh <branch|tag> [commit]      default: the commit checked out here
set -eu
branch="${1:?name the branch or the tag}"; commit="$(git rev-parse "${2:-HEAD}^{commit}")"
jobs() { gh run view "$run" --json jobs -q ".jobs[] | select(.name | startswith(\"macos\") | not) | $1"; }
run=
for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
  run="$(gh run list --workflow Test --branch "$branch" --commit "$commit" --json databaseId -q '.[0].databaseId // empty')"
  [ -z "$run" ] || break
  sleep 10
done
[ -n "$run" ] || { echo "No run of Test for $branch at $commit"; exit 1; }
# A job that waits for others appears only after them, so the list is asked again once it is complete.
while :; do
  while jobs .status | grep -qv completed; do sleep 20; done
  sleep 5
  jobs .status | grep -qv completed || break
done
jobs '[.name, .conclusion, .url] | @tsv'
! jobs .conclusion | grep -qvE 'success|skipped'
