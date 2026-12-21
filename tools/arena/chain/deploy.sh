#!/usr/bin/env bash
# Devnet only. Explicit identities. Never fall back to Solana CLI wallet defaults.
source "$(dirname "$0")/env.sh"
build
deploy="$CACHE/deploy.json"
program="$CACHE/program.json"
buffer="$CACHE/deploy-buffer-v3.json"
test -f "$deploy" && test -f "$program" || { echo "Missing dedicated Devnet files in $CACHE"; exit 1; }
test "$(solana-keygen pubkey "$program")" = "$EXPECTED" || { echo "Wrong program address"; exit 1; }
payer=$(solana-keygen pubkey "$deploy")
test "$payer" = "4czWD7ZCu3LwzK29Qh6yr96UfExe2q65xjvYjZePM7iD" || { echo "Wrong Devnet test signer"; exit 1; }
cli="$CACHE/agave-4.5.0/solana"
test -x "$cli" || { echo "Run tools/arena/chain/cli.sh for the matching deployment CLI."; exit 1; }
chain=("$cli" -u "$RPC" -k "$deploy" --commitment finalized)
test "$("${chain[@]}" genesis-hash)" = EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG || { echo "Wrong cluster"; exit 1; }
if "${chain[@]}" program show "$EXPECTED" > "$CACHE/previous.txt" 2>"$CACHE/program-check.log"; then
  "${chain[@]}" program dump "$EXPECTED" "$CACHE/current.so"
  cmp "$ARENA_SO" "$CACHE/current.so" || { echo "Different program already deployed. Refusing to overwrite."; exit 1; }
  echo "Already deployed and byte-matched."
  exit 0
fi
grep -q "Unable to find the account $EXPECTED" "$CACHE/program-check.log" || { echo "Could not establish that this program address is unused."; exit 1; }
size=$(stat --format '%s' "$ARENA_SO")
"${chain[@]}" rent "$((size+45))"
"${chain[@]}" balance "$payer"
test -f "$buffer" || solana-keygen new --silent --no-bip39-passphrase -o "$buffer"
# Capture CLI diagnostics only in the private workspace.
if ! "${chain[@]}" program deploy --program-id "$program" --upgrade-authority "$deploy" --fee-payer "$deploy" --buffer "$buffer" --max-len "$size" --use-tpu-client --max-sign-attempts 2 "$ARENA_SO" >"$CACHE/deployment.log" 2>&1; then
  echo "Deployment stopped. Inspect $CACHE/deployment.log privately. Retry with the same buffer."
  exit 1
fi
"${chain[@]}" program show "$EXPECTED" --output json
"${chain[@]}" program dump "$EXPECTED" "$CACHE/current.so"
cmp "$ARENA_SO" "$CACHE/current.so"
echo "Confirmed program bytes on Solana Devnet."
