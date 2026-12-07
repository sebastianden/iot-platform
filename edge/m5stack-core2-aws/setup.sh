#!/usr/bin/env bash
# Copies the board support, AWS IoT SDK and secure element components from the
# official Core2 for AWS IoT Kit repo (pinned commit) into ./components.
set -euo pipefail

REPO=https://github.com/m5stack/Core2-for-AWS-IoT-Kit.git
COMMIT=e1c3750e204e714ca62b93f6c20aabd7f7ce286d
COMPONENTS=(core2forAWS esp-aws-iot esp-cryptoauthlib)

cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

git -C "$tmp" init -q
git -C "$tmp" remote add origin "$REPO"
git -C "$tmp" sparse-checkout set Blinky-Hello-World/components
git -C "$tmp" fetch -q --depth 1 origin "$COMMIT"
git -C "$tmp" checkout -q FETCH_HEAD

mkdir -p components
for c in "${COMPONENTS[@]}"; do
  rm -rf "components/$c"
  cp -R "$tmp/Blinky-Hello-World/components/$c" components/
done

[ -f main/secrets.h ] || cp main/secrets.example.h main/secrets.h
echo "Done. Fill in main/secrets.h, then run: pio run -t upload -t monitor"
