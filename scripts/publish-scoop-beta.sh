#!/usr/bin/env bash
# Puts Scoop's beta package on the scoop-beta branch, for people on the beta channel (betas, and stable releases when
# those are newer). The branch only ever holds this one commit, so main doesn't get a commit for every beta.
#   scripts/publish-scoop-beta.sh <version> <SHA256SUMS.txt>     (needs GH_TOKEN and GITHUB_REPOSITORY)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="$(mktemp -d)"
node "$here/render-packages.mjs" --scoop-beta "$1" "$2" "$out"
echo "Written by CI: the newest beta for Scoop. See the README's Beta channel section on main." > "$out/README.md"
cd "$out"
git init -q -b scoop-beta
git add .
git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
  commit -q -m "Scoop beta: Flagship $1"
git push --force "https://x-access-token:$GH_TOKEN@github.com/$GITHUB_REPOSITORY.git" HEAD:refs/heads/scoop-beta
