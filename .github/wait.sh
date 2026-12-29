#!/bin/sh
# Waits for the run of "Test" and ends with its colour. It asks seldom: all sessions share one hourly limit of GitHub.
#   .github/wait.sh <branch|tag> [commit]      default: the commit checked out here
set -eu
branch="${1:?name the branch or the tag}"; commit="$(git rev-parse "${2:-HEAD}^{commit}")"
run=
for _ in 1 2 3 4 5 6; do
  run="$(gh run list --workflow Test --branch "$branch" --commit "$commit" --json databaseId -q '.[0].databaseId // empty')"
  [ -z "$run" ] || break
  sleep 20
done
[ -n "$run" ] || { echo "No run of Test for $branch at $commit"; exit 1; }
asked=0
until [ "$(gh api "repos/{owner}/{repo}/actions/runs/$run" -q .status)" = completed ]; do
  asked=$((asked + 1)); [ "$asked" -lt 20 ] || { echo "Run $run has not finished in an hour"; exit 1; }
  sleep 200
done
gh run view "$run" --json jobs -q '.jobs[] | [.name, .conclusion, .url] | @tsv'
colour="$(gh api "repos/{owner}/{repo}/actions/runs/$run" -q .conclusion)"
echo "Test: $colour"; [ "$colour" = success ]
