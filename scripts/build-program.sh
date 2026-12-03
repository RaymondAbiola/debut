#!/usr/bin/env bash
# builds the program to target/deploy/debut.so
set -euo pipefail
cd "$(dirname "$0")/../programs/debut"
cargo-build-sbf --tools-version v1.58 --sbf-out-dir ../../target/deploy
