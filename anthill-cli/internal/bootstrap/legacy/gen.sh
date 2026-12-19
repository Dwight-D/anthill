#!/bin/sh
# Generates blobs.txt: "<git blob sha1> <install path>" for every version of
# every file the pre-0.16 anthill CLI installed verbatim (.claude/skills/**,
# the six framework-invariant .anthill files, tools/*), across the framework
# history reachable from the commit below. Paths are as they were at the
# framework repository's root, which is also where a consumer installed them.
#
# Run once from the repository root:
#   sh anthill-cli/internal/bootstrap/legacy/gen.sh > anthill-cli/internal/bootstrap/legacy/blobs.txt
# The table is never regenerated: it describes a closed set of releases.
set -e
TIP=c15b186153f515664891b29c77fb55b39fecf1fb
git rev-list "$TIP" | while read -r c; do
  git ls-tree -r "$c" -- \
    .claude/skills \
    .anthill/README.md \
    .anthill/backlog/README.md \
    .anthill/dispatch/README.md \
    .anthill/escalations/README.md \
    .anthill/supervisor/brief-template.md \
    .anthill/supervisor/scratchpad/README.md \
    tools
done | awk -F'\t' '{ split($1, a, " "); print a[3] " " $2 }' | LC_ALL=C sort -u
