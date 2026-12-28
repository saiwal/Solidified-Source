#!/usr/bin/env bash
# Ship the themes: build them all, then put the result on `main` of the themes
# repo as ONE commit. Hubs `git pull` main and download every commit on it, and
# each build renames hundreds of hashed chunks, so builds stay on `dev`, which
# is never pushed.
#
#   npm run release -- 2.3-hz-12.0     # commit + tag v2.3-hz-12.0, no push
set -euo pipefail
cd "$(dirname "$0")/.."

die() { echo "release: $*" >&2; exit 1; }
themes="../hz-ddev/core/extend/theme/utsukta-themes"
t() { git -C "$themes" "$@"; }

[ -n "${1:-}" ] || die "usage: npm run release -- <version>"
tag="v${1#v}"
t check-ref-format "refs/tags/$tag" || die "'$tag' is not a valid tag"
! t rev-parse -q --verify "refs/tags/$tag" >/dev/null || die "$tag already exists"

# The release names the source commit it was built from, so that has to be true.
[ -z "$(git status --porcelain --untracked-files=no)$(git status --porcelain -- src packages themes public)" ] \
  || die "uncommitted source changes, commit them first"
[ "$(t branch --show-current)" = dev ] || die "the themes repo is not on dev"

# main takes dev's files as they are (a second `merge --squash` conflicts), so
# anything only main has, such as an edit made on GitHub, would be lost.
t fetch -q origin main
t merge-base --is-ancestor origin/main main || die "origin/main is ahead of main, pull it first"
grep -q "$(t rev-parse 'main^{tree}')" < <(t log --format=%T dev) \
  || die "main has changes dev does not, bring them over first: git -C $themes diff dev main"

# A name shared by two themes is a 500 when a hub enables both. It comes from
# composer.json's autoloader-suffix, at `composer dump-autoload`.
dup="$(grep -ho 'class ComposerAutoloaderInit[[:alnum:]_]*' "$themes"/*/vendor/composer/autoload_real.php | sort | uniq -d)"
[ -z "$dup" ] || die "themes share an autoloader name, run composer dump-autoload in them: $dup"

npm run check:hooks
npm run check:help
npm run check:keymap
npx tsc -b
npm run build:all

src="$(git rev-parse --short HEAD)"
t add -A
t diff --cached --quiet || t commit -q -m "Build $tag" -m "hubzilla-spa $src"
commit="$(t commit-tree 'dev^{tree}' -p main -m "Release $tag" -m "Built from hubzilla-spa $src")"
t update-ref refs/heads/main "$commit"
t tag -a "$tag" -m "Release $tag" "$commit"

t show --no-renames --shortstat --format='%h %s' "$commit"
echo "Not pushed. Review it, then: git -C $themes push origin main $tag"
