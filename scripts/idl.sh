#!/usr/bin/env bash
# regenerates idl/ from the program and the sdk error table from the idl
set -euo pipefail
cd "$(dirname "$0")/.."
anchor idl build -p debut -o idl/debut.json -t idl/debut.ts
node scripts/gen-errors.ts
