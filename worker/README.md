# SalmeStar – Worker og relé (strøm G)

Én Cloudflare Worker som serverer de statiske byggene og slipper mobil og storskjerm til samme rom.

## Oppsett

| Sti | Hva |
| --- | --- |
| `/` | `apps/host/dist` (storskjerm) |
| `/m/` | `apps/phone/dist` (mobil, bygger med `base: "./"`) |
| `/spike/host.html`, `/spike/phone.html` | W0-testsidene (`worker/spike/`), bare med `SPIKE=1` (`pnpm build:spike`, og `pnpm dev`) |
| `POST /api/rooms` | Lager rom. Svar: `RoomCreated` |
| `GET /api/rooms/{code}/host` | WebSocket for verten. Tokenet sendes som under-protokoll: `new WebSocket(url, ["salmestar", "token." + hostToken])`. Relé ekko-er `salmestar`. Feil token gir 403 |
| `GET /api/rooms/{code}/play` | WebSocket for mobil |

`pnpm build` i `worker/` (uten testsidene; `pnpm build:spike` tar dem med) kjører `scripts/assemble.mjs`, som kopierer `apps/host/dist`, `apps/phone/dist` og `spike/` til `worker/public/` (ikke i git). Den bygger ikke appene; root-`pnpm build` bygger dem først (worker har dem som workspace-avhengigheter, så rekkefølgen blir riktig). Bare `/api/*` går gjennom Worker-koden (`run_worker_first`), resten serveres direkte av static assets.

## Rommet (`src/room.ts`)

- Durable Object med SQLite-lagring og WebSocket Hibernation. Navnet er romkoden.
- Lagrer bare vertstoken, `hostGoneAt` og `closed`. Tonehøyde lagres ikke og meldinger logges ikke.
- Mobil → vert: `RelayToHost::FromPlayer { conn, msg }`. Vert → mobil: `ToPlayer`, `ToAll`, `Kick`, `Close`.
- Verten kobler til: `Ready { code, conns }`, mobilene får `HostStatus { connected: true }`. Ny vertstilkobling erstatter den gamle (den gamle lukkes med kode 4000).
- Verten forsvinner: mobilene får `HostStatus { connected: false }`, og en alarm stenger rommet etter `HOST_GRACE_MS`. Også et rom der verten aldri kom stenges etter fristen. Stengt rom svarer `roomClosed` i ti minutter, deretter ryddes det helt bort.
- Mobilen avvises med `Rejected { code }` (og lukking med kode 1008): `roomNotFound`, `roomClosed`, `roomFull` (over `MAX_PLAYERS_PER_ROOM`), `wrongVersion` (join med feil `protocolVersion`), `kicked`, `tooMuchTraffic` (over `MAX_MESSAGE_BYTES` eller over 60 meldinger i sekundet).
- Join mens verten er borte når ikke fram. Mobilen får `HostStatus { connected: false }`, og når den blir `true` skal mobilen sende `Join` (på nytt).
- **Origin:** `POST /api/rooms`, `/host` og `/play` avviser (403) `Origin` som ikke er samme opprinnelse som forespørselen eller localhost/127.0.0.1. Uten Origin (curl, tester) slipper de gjennom.
- **Ratebegrensning per IP** (Workers Rate Limiting, `ratelimits` i `wrangler.jsonc`): 10 nye rom i minuttet (429) og 60 mobil-tilkoblinger i minuttet (mobilen får `Rejected tooMuchTraffic`). Valgfri: uten binding er den av. Grensene deles av alle bak samme IP (en skole).
- **Keepalive:** klienten sender den rene teksten `ping` (ikke JSON) hvert 25. sekund og får `pong` av Workers auto-svar, uten å vekke objektet. En tilkobling uten noe som helst på 75 s regnes som død og ryddes bort når noen kobler til (mobilen meldes borte til verten, en død vert regnes som borte). Døde tilkoblinger teller ikke mot `MAX_PLAYERS_PER_ROOM`.
- **Vertskode 4000:** erstattet av en nyere vertstilkobling. Vertsklienten skal ikke koble til på nytt automatisk ved 4000.
- **Mobilappen under `/m/`:** navigasjon til ukjent adresse gir `/m/`-appen (ikke vertsappen), manglende filer gir 404.
- **CSP** i `_headers` (se `scripts/assemble.mjs`): bare egen opprinnelse. `'unsafe-eval'` trengs foreløpig av PixiJS.
- Reléet forstår bare meldingstypene `join`, `ping` og `frames` fra mobil. Alt annet droppes.

## Kommandoer

```bash
pnpm --filter @salmestar/worker test        # vitest + workerd (Miniflare)
pnpm --filter @salmestar/worker typecheck
pnpm --filter @salmestar/worker dev         # wrangler dev på http://localhost:8787
```

W0-test: åpne `http://localhost:8787/spike/host.html`, trykk «Lag rom», skann QR-koden (eller åpne lenken i en annen fane). På telefon kreves HTTPS for mikrofon (deploy til `*.workers.dev`), men «syntetisk tone» virker uten. `?auto` på vertssiden lager rom ved lasting; `?room=KODE&synth&auto` på mobilsiden starter uten klikk.

## Deploy

**W0-test (ute siden 29. des. 2026):** https://salmestar-w0.richard-fossland.workers.dev, med testsidene. Egen Worker, `salmestar-w0`, så den ikke tar navnet til den ekte appen.

Deploy fra en egen, ren worktree på `origin/main`, ikke fra hovedmappa:

```bash
pnpm install --frozen-lockfile && pnpm build                                        # i roten
pnpm --filter @salmestar/worker build:spike                                         # tar med /spike/
pnpm --filter @salmestar/worker exec wrangler deploy --name salmestar-w0
```

Bruk ikke felles `CARGO_TARGET_DIR` med hovedmappa: da feiler WASM-bygget. Sjekk at `worker/public/index.html` og `worker/public/m/index.html` finnes før `wrangler deploy`, ellers legges en tom side ut. W2 ble lagt ut her 29. des., første salme (W3) 30. des.

Det første minuttet etter en deploy kan enkelte filer gi 404 mens versjonen sprer seg. Vent litt og last siden på nytt. Legg aldri ut rett før eller under en klubbkveld.

Slett testen når W0 er ferdig: `wrangler delete --name salmestar-w0`.

**Produksjon (W6, ikke gjort):** `pnpm build` uten testsidene, `wrangler deploy` (navnet `salmestar`), og `salmestar.sundaysuite.app` som custom domain i `wrangler.jsonc`. Workers Free holder (Durable Objects med SQLite er med).
