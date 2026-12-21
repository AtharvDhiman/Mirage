#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/../../../solana"
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
export CACHE="$HOME/.cache/mirage-arena"
mkdir -p "$CACHE"
export CARGO_TARGET_DIR="$CACHE/target"
export CARGO_BUILD_JOBS=1
export ARENA_SO="$CARGO_TARGET_DIR/deploy/mirage_arena.so"
export EXPECTED=6knQKvwJRaijHe7P8PTa9pwSVyzVphtgk7Gmzx1KFEPa
export RPC=https://api.devnet.solana.com
build() {
  cargo build-sbf --arch v3 --tools-version v1.57 --sbf-out-dir "$CARGO_TARGET_DIR/deploy" --manifest-path programs/mirage_arena/Cargo.toml -j 1 -- --locked
  sha256sum "$ARENA_SO"
}
