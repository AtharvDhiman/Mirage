#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
export CARGO_TARGET_DIR="$HOME/.cache/mirage-arena/target"
export CARGO_BUILD_JOBS=1
mkdir -p "$CARGO_TARGET_DIR/deploy"
cargo test -j1 --locked
cargo build-sbf --arch v3 --tools-version v1.57 --sbf-out-dir "$CARGO_TARGET_DIR/deploy" --manifest-path Cargo.toml -j 1 -- --locked
sha256sum "$CARGO_TARGET_DIR/deploy/mirage_private.so"
temporary="$CARGO_TARGET_DIR/mirage_private.json"
anchor idl build -p mirage_private -o "$temporary" -- --locked
cmp "$temporary" idl/mirage_private.json
echo 'Private IDL matches the checked-in definition.'
