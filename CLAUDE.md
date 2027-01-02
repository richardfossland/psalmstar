# PsalmStar

Ironisk SingStar-spill med salmer for ungdomsklubb, tensing og klasserom.
Full plan: `docs/PLAN.md`. **«Web-app først» er gjeldende**, deretter «Endringer 19. des.», deretter resten.
PsalmStar bygges nå som web-app på `psalmstar.sundaysuite.app`. Tauri-delene (`src-tauri/`) beholdes til en eventuell lokal app, men utvikles ikke videre nå.
Arbeidsstrømmer og briefer: `docs/AGENTS.md`.

## Stack
- Web: `apps/host` (storskjerm) og `apps/phone` (mobil) i nettleseren. `crates/psalmstar-wasm` (poeng) og `crates/pitch-wasm` (tonehøyde) er Rust kompilert til WASM. `packages/audio-web` står for Web Audio og mikrofon. `worker/` er Cloudflare Worker med én Durable Object per rom.
- Tauri 2 (Rust) i `src-tauri/` (parkert). Preact + signals + TS + Vite i `apps/host` (storskjerm) og `apps/phone` (mobil). PixiJS tegner spillet.
- `crates/encore-core`: kopi av Encores kjerne (MIT). Parser, tonehøyde og poeng. **Endre så lite som mulig**, og før hver endring i `crates/encore-core/PATCHES.md`.
- `crates/psalmstar-core`: PsalmStar-regler oppå encore-core.
- `crates/psalmstar-protocol`: alle meldingstyper. TS genereres til `packages/protocol/src/generated/` (rediger aldri disse for hånd).
- Tauri-delen: axum mot mobil, cpal + symphonia for lyd (parkert). pnpm-workspace + Cargo-workspace.

## Regler
- All brukertekst på norsk bokmål. Humortekst ligger i `content/*.json`, aldri hardkodet. Tonen er frekk (bestemt 31. des.): alle kirketradisjoner kan ertes, også gospel, høykirkelig, lovsang og bedehus. Vi spøker med stil, vaner og sangprestasjoner, aldri med overgrep eller hvem folk er, og ingen replikk peker ut én sanger mens det synges. Bibelsitater gjengis alltid ordrett (1930) med henvisning, og feilsiteres aldri.
- Poeng regnes i Rust (WASM i nettleseren). Storskjermen tegner bare `HostEvent`-er, og regner ingenting selv.
- Ingen lydstrøm over nettverket, bare `PitchFrame`-pakker.
- Ingen innlogging. Ingen kall til andre enn vår egen Worker. Ingen analyse, sporing, CDN-fonter eller tredjepartsskript. Fonter og lyd ligger i bygget.
- Reléet lagrer og logger ikke tonehøyde. Egne sanger lastes aldri opp, de lagres bare i nettleseren.
- UltraStar-formatet leses uendret. PsalmStar-data ligger i `psalmstar.json`.
- **Aldri kopier GPL-kode** (UltraStar Deluxe, Vocaluxe, Performous, aubio/AllKaraoke `yin*`). MIT/Apache/0BSD-kode får kildekommentar øverst i fila og en linje i `THIRD_PARTY_NOTICES.md`.
- `crates/psalmstar-protocol` er kontrakten mellom arbeidsstrømmene. Endringer der går via koordinatoren.
- Hold deg innenfor filene din arbeidsstrøm eier (se `docs/AGENTS.md`). `src-tauri/src/lib.rs` får bare én `mod`-linje og registreringer per strøm.
- Kjør alle sjekker under før hver commit.

## Kommandoer
- `pnpm install` – første gang
- `pnpm build:wasm` – bygg `psalmstar-wasm` og `pitch-wasm` (trengs før typesjekk, test og dev av storskjermen)
- `pnpm --filter @psalmstar/host dev` – storskjermen som web-app på http://localhost:1420 (`?feed=fake` gir bare spillskjermen med falsk sanger)
- `pnpm dev` – Tauri-vert i utviklingsmodus (parkert)
- `pnpm lag:sang <id>` – lag lyd og sangfil av notene i `noter/` (se `packages/noter/README.md`)
- `pnpm test:worker` – reléets tester (Cloudflare Worker)
- `pnpm test` – alle TS-tester (Vitest)
- `pnpm e2e [løype …]` – hele spillet i nettleser med simulerte mobiler, mot lokal server (krever `pnpm build` først). `PORT=…` når flere kjører samtidig. Løypene står i `e2e/kjor.mjs`
- `pnpm typecheck` og `pnpm build` – TS-typesjekk og bygg av begge frontendene
- `cargo test --workspace` – alle Rust-tester (genererer også TS-protokolltypene)
- `cargo clippy --workspace --all-targets -- -D warnings`
