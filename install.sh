#!/bin/sh
# Installs or updates the skl command. Repeating it is safe: skills, projects and the library are not touched.
#   curl -fsSL https://raw.githubusercontent.com/KirillSachkov/skill-library/main/install.sh | sh
# Remove everything again: skl uninstall
set -eu

package=${SKL_PACKAGE:-https://github.com/KirillSachkov/skill-library/releases/latest/download/skill-library.tgz}
stop() { printf '%s\n' "$1" >&2; exit 1; }

command -v git >/dev/null 2>&1 || stop 'Git is needed: https://git-scm.com'
command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1 || stop 'Node.js 20 or newer is needed: https://nodejs.org'
node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 20 ? 1 : 0)' || stop "Node.js 20 or newer is needed, this one is $(node --version): https://nodejs.org"

# An installed program is updated where it stands. A new one goes to npm's folder, or to ~/.local when npm's needs root.
prefix=
if old=$(command -v skl 2>/dev/null); then
  prefix=$(node -p 'require("fs").realpathSync(process.argv[1]).match(/^(.*)\/lib\/node_modules\/@kirillsachkov\/skill-library\//)?.[1] ?? ""' "$old")
fi
if [ -z "$prefix" ]; then
  prefix=$(npm prefix -g)
  if [ -d "$prefix/lib/node_modules" ]; then place="$prefix/lib/node_modules"; else place="$prefix"; fi
  [ -w "$place" ] || prefix="$HOME/.local"
fi
npm install -g --prefix "$prefix" --no-audit --no-fund --loglevel=error "$package"

skl="$prefix/bin/skl"
printf '\nskl %s is installed in %s\n' "$("$skl" version)" "$prefix/bin"
case ":$PATH:" in
  *":$prefix/bin:"*) ;;
  *) printf 'Add this folder to PATH, then open a new terminal:\n  export PATH="%s/bin:$PATH"\n' "$prefix" ;;
esac
printf 'Next: skl init creates your library, skl doctor checks the one you have.\n'
