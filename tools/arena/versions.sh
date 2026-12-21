#!/usr/bin/env bash
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
for tool in rustc cargo solana anchor cargo-build-sbf; do
  if command -v "$tool" >/dev/null; then "$tool" --version | head -1
  else echo "$tool unavailable"; fi
done
