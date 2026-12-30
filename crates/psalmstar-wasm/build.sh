#!/usr/bin/env bash
# Bygger psalmstar-wasm til crates/psalmstar-wasm/pkg/ (target «web»: brukes av nettleser og, via initSync, av Node-testen).
# Krever målet wasm32-unknown-unknown og wasm-bindgen-cli i samme versjon som workspacen (se rot-Cargo.toml).
set -euo pipefail
cd "$(dirname "$0")/../.."
cargo build --target wasm32-unknown-unknown --release -p psalmstar-wasm
wasm-bindgen --target web --out-dir crates/psalmstar-wasm/pkg --out-name psalmstar_wasm \
  target/wasm32-unknown-unknown/release/psalmstar_wasm.wasm
ls -l crates/psalmstar-wasm/pkg/psalmstar_wasm_bg.wasm
