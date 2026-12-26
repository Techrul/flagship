#!/usr/bin/env bash
# Puts Scoop's beta package on the scoop-beta branch, for people on the beta channel (betas, and stable releases when
# those are newer). A branch of its own, so main doesn't get a commit for every beta. Always a normal commit on top:
# this repo's rules don't allow force pushes.
#   scripts/publish-scoop-beta.sh <version> <SHA256SUMS.txt>     (needs GH_TOKEN and GITHUB_REPOSITORY)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
sums="$(realpath "$2")"
out="$(mktemp -d)"
remote="https://x-access-token:$GH_TOKEN@github.com/$GITHUB_REPOSITORY.git"

if [ -n "$(git ls-remote --heads "$remote" scoop-beta)" ]; then
  git clone -q --depth 1 --branch scoop-beta "$remote" "$out"
else
  git init -q -b scoop-beta "$out"
fi
node "$here/render-packages.mjs" --scoop-beta "$1" "$sums" "$out"
echo "Written by CI: the newest beta for Scoop. How to use it: docs/scoop.md on the main branch." > "$out/README.md"
cd "$out"
git add .
if git diff --cached --quiet; then echo "Already up to date."; exit 0; fi
git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
  commit -q -m "Scoop beta: Flagship ${1#v}"
git push "$remote" HEAD:refs/heads/scoop-beta
