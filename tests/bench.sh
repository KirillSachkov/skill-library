#!/bin/sh
# The Skills tab on the bench of herdr-kit, a Linux with Herdr in Docker: this commit, a Node.js and the stand of tests/stand.mjs.
#   BENCH=skl-<task> tests/bench.sh      after `BENCH=skl-<task> bench/bench up` in herdr-kit; again after each commit
set -eu
: "${BENCH:?name your bench: BENCH=skl-<task>}"
cd "$(dirname "$0")/.."
in_() { docker exec -i "$BENCH" sh -ec "$1"; }
in_ 'command -v node >/dev/null' || docker run --rm node:22-bookworm-slim cat /usr/local/bin/node | in_ 'cat > /tmp/node; test -s /tmp/node; chmod +x /tmp/node; mv /tmp/node /usr/local/bin/node'
git archive HEAD | in_ 'rm -rf /program; mkdir /program; tar -x -C /program'
in_ '
  [ -f ~/stand/env.sh ] || {
    node /program/tests/stand.mjs ~/stand >/dev/null
    mkdir -p ~/.config/skill-library; cp -R ~/stand/config/. ~/.config/skill-library/
    cat ~/stand/gitconfig >> ~/.gitconfig
    ln -sf ~/stand/bin/gh /usr/local/bin/gh; ln -sf /program/bin/skl.mjs /usr/local/bin/skl
  }
  skl herdr --apply; skl version'
