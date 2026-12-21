#!/usr/bin/env bash
# No deployment or public transaction. A first build needs package registries,
# the compiler and a read-only Devnet download of the Metaplex Core executable.
source "$(dirname "$0")/env.sh"
export ARENA_VECTORS="$CACHE/reference.csv"
export CORE_SO="$CACHE/core.so"
export RUST_TEST_THREADS=1
if command -v node.exe >/dev/null; then
  nodebin=node.exe
else
  nodebin=node
fi
(
  cd ..
  "$nodebin" node_modules/tsx/dist/cli.mjs tools/arena/vectors.ts > "$ARENA_VECTORS"
)
test "$(wc -l < "$ARENA_VECTORS")" -eq 1226
if ! test -f "$CORE_SO"; then
  python3 - "$CORE_SO" <<'PY'
import base64,hashlib,json,pathlib,sys,urllib.request
def read(method,params):
    req=urllib.request.Request("https://api.devnet.solana.com",json.dumps(dict(
        jsonrpc="2.0",id=1,method=method,params=params)).encode(),{"Content-Type":"application/json"})
    return json.load(urllib.request.urlopen(req, timeout=35))["result"]
if read("getGenesisHash",[])!="EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG":
    raise ValueError("Unexpected genesis")
def account(address):
    account=read("getAccountInfo",[address,dict(commitment="finalized",encoding="base64")])["value"]
    if account["owner"]!="BPFLoaderUpgradeab1e11111111111111111111111":
        raise ValueError("Unexpected loader")
    return base64.b64decode(account["data"][0])
def key(address):
    value=int.from_bytes(address,"big")
    out=""
    while value:
        value,i=divmod(value,58)
        out="123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"[i]+out
    return "1"*(len(address)-len(address.lstrip(bytes([0]))))+out
binary=account(key(account("CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d")[4:]))[45:]
if hashlib.sha256(binary).hexdigest()!="7e033fd24ce189d9e7dc2600152c6c88ce80d662deeeb7ecc64f0c8437867cf7":
    raise ValueError("Core artifact changed. Review the new release before updating the digest.")
pathlib.Path(sys.argv[1]).write_bytes(binary)
PY
fi
echo "7e033fd24ce189d9e7dc2600152c6c88ce80d662deeeb7ecc64f0c8437867cf7  $CORE_SO" | sha256sum -c -
build
anchor idl build -p mirage_arena --no-docs -o "$CACHE/checked-idl.json" -- --locked
cmp idl/mirage_arena.json "$CACHE/checked-idl.json"
cargo test --locked --features idl-build -j1 --lib --test rules
CARGO_TARGET_DIR="$CACHE/svm" cargo test --locked -j1 --manifest-path tests-svm/Cargo.toml --test arena -- --nocapture
