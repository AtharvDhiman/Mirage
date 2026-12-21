#!/usr/bin/env bash
# Dedicated Devnet-only private extension, independent of the ranked program.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
cache="$HOME/.cache/mirage-arena"
cli="$cache/agave-4.5.0/solana"
payer="$cache/deploy.json"
program="$cache/private-program.json"
buffer="$cache/private-buffer-v3.json"
app="$cache/target/deploy/mirage_private.so"
key='DsTrEQR8TANCSVnfyg3aiwKPXaa4wgrbcnFonoeZf7CS'
deployer='4czWD7ZCu3LwzK29Qh6yr96UfExe2q65xjvYjZePM7iD'
test "$(solana-keygen pubkey "$payer")" = "$deployer"
test "$(solana-keygen pubkey "$program")" = "$key"
test -f "$app" && test -x "$cli" || { echo 'First build the SBF file and obtain the supported Agave CLI.'; exit 1; }
test "$(sha256sum "$app" | cut -d' ' -f1)" = e9711e4854f4618cd21eaa03ae3c395b4f606e11beabb434182e2ffc6ef37b48 || { echo 'Private program has changed. Stop for review.'; exit 1; }
rpc=("$cli" -u https://api.devnet.solana.com -k "$payer" --commitment finalized)
test "$("${rpc[@]}" genesis-hash)" = EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG
verify() {
  "${rpc[@]}" program dump "$key" "$cache/private-deployed.so"
  cmp "$app" "$cache/private-deployed.so"
  "${rpc[@]}" program show "$key" --output json
  echo 'Finalized Devnet program bytes match the reviewed SBF artifact.'
}
if "${rpc[@]}" program show "$key" >"$cache/private-previous.log" 2>"$cache/private-address-check.log"; then
  verify
  exit 0
fi
grep -q "Unable to find the account $key" "$cache/private-address-check.log" || { echo 'Cannot establish that this program address is unused.'; exit 1; }
size=$(stat -c %s "$app")
"${rpc[@]}" rent "$((size+45))"
balance=$("${rpc[@]}" balance "$deployer" --lamports | cut -d' ' -f1)
echo "Dedicated payer test balance $balance lamports"
if [[ "${1:-}" != '--execute' ]]; then echo 'Read-only preflight.'; exit 0; fi
if [[ ! -e "$buffer" ]]; then
   test "$balance" -ge 2600000000 || { echo 'Insufficient reserve for the private test buffer.';exit 1; }
   solana-keygen new --silent --no-bip39-passphrase -o "$buffer" > /dev/null
fi
test "$balance" -ge 1800000000 || { echo 'Insufficient reserve for a retry.'; exit 1; }
if ! "${rpc[@]}" program deploy --program-id "$program" --upgrade-authority "$payer" --fee-payer "$payer" --buffer "$buffer" --max-len "$size" --use-tpu-client --max-sign-attempts 2 "$app" > "$cache/private-deployment.log" 2>&1; then
  echo 'Private deployment stopped. Reuse this private buffer after checking status.'
  exit 1
fi
verify
