#!/usr/bin/env bash
# Private WSL cache. This only extracts the official CLI. No global install or config changes.
source "$(dirname "$0")/env.sh"
test "$(uname -sm)" = "Linux x86_64"
archive="$CACHE/solana-release-4.5.0.tar.bz2"
if [[ ! -f "$archive" ]]; then
  curl --fail --location --retry 2 --max-time 180 \
    https://github.com/anza-xyz/agave/releases/download/v4.5.0/solana-release-x86_64-unknown-linux-gnu.tar.bz2 \
    -o "$archive.part"
  mv "$archive.part" "$archive"
fi
# GitHub releases API digest on the tagged anza-xyz/agave v4.5.0 asset.
echo "cac2dbc6ac279d0742baa5750d6ce09fded5fbac18409afce862ff97b56ceb5f  $archive" | sha256sum -c -
mkdir -p "$CACHE/agave-4.5.0"
tar -xjf "$archive" -C "$CACHE/agave-4.5.0" --strip-components=2 solana-release/bin/solana
"$CACHE/agave-4.5.0/solana" --version
