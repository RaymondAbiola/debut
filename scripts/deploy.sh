#!/usr/bin/env bash
# usage: DEPLOY_KEYPAIR=<path to a funded keypair file> scripts/deploy.sh [devnet|mainnet-beta|<rpc url>]
# the deploy keypair becomes the upgrade authority; the program id comes from target/deploy/debut-keypair.json
set -euo pipefail
cd "$(dirname "$0")/.."
cluster="${1:-devnet}"
: "${DEPLOY_KEYPAIR:?set DEPLOY_KEYPAIR to the keypair file that pays and holds upgrade authority}"
test -f target/deploy/debut-keypair.json || { echo "missing target/deploy/debut-keypair.json (the program id keypair)"; exit 1; }
scripts/build-program.sh
solana program deploy --url "$cluster" --keypair "$DEPLOY_KEYPAIR" --program-id target/deploy/debut-keypair.json target/deploy/debut.so
program=$(solana-keygen pubkey target/deploy/debut-keypair.json)
echo "deployed $program to $cluster"

# publish the idl so explorers can decode transactions; init works once, upgrade after that
idl=(--filepath idl/debut.json --provider.cluster "$cluster" --provider.wallet "$DEPLOY_KEYPAIR")
anchor idl init "${idl[@]}" "$program" || anchor idl upgrade "${idl[@]}" "$program"
