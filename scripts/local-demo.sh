#!/usr/bin/env bash
# runs the full demo on a local validator preloaded with a Raydium CPMM pool fixture
set -euo pipefail
cd "$(dirname "$0")/.."
dir=.local-demo
mkdir -p "$dir"
test -f "$dir/usdc-authority.json" || solana-keygen new --no-bip39-passphrase --silent -o "$dir/usdc-authority.json" >/dev/null
node packages/demo/src/fixture.ts "$dir" "$(solana-keygen pubkey "$dir/usdc-authority.json")"
test -f target/deploy/debut.so || scripts/build-program.sh
if solana cluster-version -u http://127.0.0.1:8899 >/dev/null 2>&1; then echo "something is already serving on port 8899, stop it first"; exit 1; fi
# shellcheck disable=SC2046
solana-test-validator --reset --quiet --ledger "$dir/ledger" \
  --bpf-program 2xHEH5W7Gct8cNFKZ9rnfNKSxsRK17r3ZvJe8M1HXFDh target/deploy/debut.so \
  $(cat "$dir/validator-args.txt") > "$dir/validator.log" 2>&1 &
validator=$!
trap 'kill $validator 2>/dev/null || true' EXIT
until solana cluster-version -u http://127.0.0.1:8899 >/dev/null 2>&1; do sleep 1; done
DEBUT_FIXTURE="$dir" node packages/demo/src/demo.ts --follow
