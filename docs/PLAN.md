# PsalmStar – implementeringsplan

18\. des. 2026 · @Richard Fossland · revidert 19. des. 2026 (to ganger)

> **Nytt navn 30. des.:** Spillet het SalmeStar til og med 30. des. 2026. Nå heter det PsalmStar og ligger på
> `psalmstar.sundaysuite.app`. Teksten i spillet er fortsatt på norsk.
>
> **Revisjon 19. des. kveld:** PsalmStar blir en web-app først. Seksjonen «Web-app først» rett under
> gjelder foran alt annet. Tauri-delene beholdes til en eventuell lokal app senere.
>
> **Revisjon 19. des.:** Etter søk etter lignende prosjekter gjenbruker vi kjernen fra
> [Encore](https://github.com/lagmoellertim/encore) (MIT). Seksjonen «Endringer 19. des.»
> rett under er gjeldende der den avviker fra resten av dokumentet.

## Web-app først – 19. des. kveld (gjeldende)

Richard har bestemt at PsalmStar i første omgang skal være en **web-app** på `psalmstar.sundaysuite.app`, som Turnering, Sjakk og Quiz. En lokal app kan komme senere. Derfor blir Tauri-arbeidet (`src-tauri/`, Rust-lyd og `game.rs`) liggende urørt. Seksjonen under gjelder foran både «Endringer 19. des.» og resten av dokumentet der de er uenige.

### Hva som endres

| | Før (Tauri) | Nå (web) |
| --- | --- | --- |
| Hvor det kjører | Installert app på PC-en | Nettleser på PC-en mot projektor (Chrome eller Edge anbefales, Safari skal virke) |
| Nett | Lokalt wifi, uten internett | **Krever internett.** Wifi eller mobildata på mobilene, internett på PC-en |
| Mobil som mikrofon | HTTPS på lokalnett (største risiko, reiseruter anbefalt) | Vanlig HTTPS på `psalmstar.sundaysuite.app`. Klientisolasjon på skolenett spiller ingen rolle, fordi alt går via internett |
| Avspilling og klokke | symphonia + cpal i Rust | Web Audio (`AudioContext`). Lydutgangens tid er hovedklokka |
| Poengberegning | Rust i Tauri | **Fortsatt Rust**, kompilert til WebAssembly og kjørt i nettleseren |
| Vertens mikrofon | cpal, valgfri kanal | `getUserMedia`. Én mikrofon per enhet, uten kanalvalg |
| Turnering | 4, 8 eller 16 | Tre til seksten. Går det ikke opp, står noen over i første runde. Reglene ligger i `modes/tournament.rs`, og turneringen bare i nettleseren (`sessionStorage`) |
| «Bibel eller kjøleskapsmagnet?» | Alle, opptil 30 | Fem sitater på rad fra «Hva vil dere gjøre?» eller resultatet, og ett sitat av seg selv mellom salmene (kan slås av). Svar på mobilen innen 20 sekunder. Hvert riktig svar gir 250 poeng på topplista (`QUIZ_BONUS`), men ikke til laget. Flest riktige får prisen «Kveldens skriftlærde». Tekst i `content/quiz.nb.json` |
| Kort versjon | Fantes ikke | Velges under «Tilpass». De første versene, minst 40 sekunder sang, og alltid minst ett vers kortere enn hele. Lyden klippes i pusten mellom versene (`web/medley.ts`). Solo har egne rekorder for kort versjon |
| Potpurri | Fantes ikke | To til seks sanger etter hverandre, med ett eller to vers av hver. Rundt seks sekunder fra siste tone til neste ord: orgelet improviserer en ny overgang hver gang (`packages/noter/src/overgang.mjs`), og forspillet til neste sang er ikke med. «Overrask oss» trekker tre til seks sanger. Ikke i turnering eller solo |
| Alene, uten mobil | Sangvalg med mikrofon per spiller | **Solo:** én sanger med mikrofonen på PC-en, mot sin egen rekord. Rekordene ligger bare i nettleseren (`localStorage`) |
| Lydkort med flere kanaler | Kanal 1–8 per spiller | **Ikke i web-versjonen.** Venter til en lokal app |
| Sanger | Mappe på PC-en | Frie salmer ligger på serveren. Egne sanger lastes inn i nettleseren og lagres der, uten opplasting |
| Innlogging | Ingen | Ingen. Romkode og QR, som Chase og Quiz |

**Menyen (1. jan. 2027): ett valg om gangen.** «Kom i gang» → «Hva vil dere gjøre?» (spillemåte, turnering eller quiz) → «Hva vil dere synge?» (tema) → salmen → «Syng!». Etter en salme går det rett til temaene, med samme spillemåte. Ønsker fra mobilene ligger på egen linje over temaene, og vises bare når noen har ønsket. Lengde og melodistemme ligger bak «Tilpass». Lydsjekk, prøvelinje, «Slik gjør dere» og bryterne for utdrag og quiz ligger bak «Lyd og hjelp». Solo startes bare fra forsiden. Vanskelighetsgrad er tatt bort i web-appen: alle synger på middels (`LEVEL` i `web/roundSetup.ts`). Skjermene ligger i `screens/menu/` og `screens/songs/SongMenu.tsx`.

Det som står seg: storskjermen (Preact og PixiJS), `encore-core`, `psalmstar-core`, protokollen i `crates/psalmstar-protocol`, sangformatet, humortekstene i `content/` og testene.

### Arkitektur

```
 Mobil (nettleser)                Cloudflare                   Storskjerm (nettleser på PC-en)
 ┌───────────────────┐   wss    ┌──────────────────────┐  wss  ┌────────────────────────────────┐
 │ getUserMedia      │ ───────▶ │ Worker               │ ────▶ │ Rom-tilkobling (vert)          │
 │ AudioWorklet:     │ PitchFrame│  └ Durable Object   │       │ psalmstar-wasm:                │
 │  PitchDetector    │  i pakker │    per rom (ruter,  │       │  ScoringSession → HostEvent    │
 │  (encore-core,    │ ◀─────── │    lagrer ingenting) │ ◀──── │ Web Audio: avspilling + klokke │
 │  WASM)            │ klokke,   └──────────────────────┘       │ getUserMedia: vertens mikrofon │
 │ Wake Lock         │ status                                   │ PixiJS-skjermen (uendret)      │
 └───────────────────┘                                          └────────────────────────────────┘
```

- **Verten er nettleseren på storskjermen.** Den eier spillet, spiller av lyden og regner poengene, slik Tauri-verten gjorde. Serveren regner ingenting.
- **`crates/psalmstar-wasm` (ny)** er et tynt lag med wasm-bindgen over `ScoringSession`: last sang, legg til spillere, send inn frames, les ut `HostEvent`. Det er de samme JSON-typene Tauri sender i dag. Storskjermen får en ny `webFeed.ts` ved siden av `fakeFeed.ts` og `tauriFeed.ts`, og selve skjermen endres ikke.
- **Mobilen bruker samme `PitchDetector`** (encore-core som WASM) i en AudioWorklet. Den sender bare `PitchFrame`-er, samlet i pakker omtrent ti ganger i sekundet. Det går aldri lyd over nettet.
- **Relé: én Cloudflare Durable Object per rom**, med WebSocket Hibernation, slik Chase gjør (ADR-033 der). Romkoden er objektets navn.
  - Reléet sender mobilenes pakker bare til verten, og vertens meldinger bare til riktig mobil.
  - Det lagrer ingenting utover hvem som er koblet til, og logger ikke tonehøyde.
  - Verten får et hemmelig vertstoken når rommet lages, så ingen andre kan late som de er verten.
- **Hvorfor ikke Supabase broadcast** (som SundayRoom): Supabase teller hver melding én gang per mottaker på kanalen. Fire mobiler med ti pakker i sekundet og ni mottakere blir rundt 360 meldinger i sekundet, mens gratisplanen tåler 100 for hele det delte prosjektet. Reléet ruter direkte og har ikke dette taket.
- **Hvorfor ikke Next.js:** skjermene er allerede Preact og Vite, og spillet er én side med lerret. Bygget legges ut som statiske filer i samme Worker som reléet (Workers static assets) og deployes med `wrangler`. Domenet blir `psalmstar.sundaysuite.app` som de andre. Det trengs verken database eller tjenestenøkkel.
- **Ideer vi tar fra SundayRoom:** romkode med fire bokstaver og spiller-id i localStorage, slik at samme mobil blir samme spiller etter brudd. Verten lagrer også tilstanden fortløpende, så en omlasting av storskjermen gjenopptar runden. Vi bygger ikke på SundayRoom-koden nå, fordi den går over Supabase og ikke er deployet.

### Tid og forsinkelse

- Mobilen synkroniserer klokka med verten via ping/pong gjennom reléet. Hver frame stemples med **sangtiden da lyden ble fanget**.
- Nettforsinkelsen påvirker derfor ikke poengene, bare hvor fort tonekurven dukker opp på skjermen. Verten venter en kort frist (ca. 300 ms, justerbar) før en note gjøres opp.
- Forsinkelsen fra høyttaler til mikrofon trekkes fra én gang, i `ScoringSession`. Den måles på to måter:
  - **Lydsjekken** (foreslås før første sang, kan hoppes over og tas på nytt under «Lyd og hjelp»): storskjermen spiller en fanfare, mobilene sender tonehøydene de hører, og `sync_check.rs` finner avviket (0–1000 ms). Lyden forlater aldri mobilen.
  - **Under sang** (`latency.rs`): finjusterer hele tiden, og er reserven når lydsjekken er hoppet over.
- Er høyttaleren treg (Bluetooth, TV), tegnes tekst og noter like mye senere (`displayDelayMs`), så de følger lyden i rommet. Høyttalerens del er den raskeste mobilens forsinkelse minus 80 ms for en vanlig mikrofon. Resten rettes med «Tidligere» og «Senere» under sangen.
- Storskjermfanen må være synlig. Nettlesere struper skjulte faner, akkurat som WKWebView gjorde. Avspilling og poeng går videre, men tegningen stopper.

### Sanger og rettigheter

- **Frie salmer** (public domain, egne opptak) ligger som statiske filer i Worker-bygget og vises i sangvalget for alle.
- **Egne sanger:** Richard velger en mappe eller zip i nettleseren. Sangen valideres og lagres i nettleserens egen lagring (IndexedDB eller OPFS) på den PC-en. Den lastes aldri opp, så vi distribuerer ingenting vi ikke har lov til å dele.
- Lydformat i sangpakkene: mp3 eller m4a (AAC), som alle nettlesere spiller. Importen advarer mot formater Safari ikke støtter.
- `licensed`-pakker og lisensfil (lovsang) venter til etter web-versjonen.

### Regler som endres

- «Ingen skytjenester, ingen eksterne kall» blir: **ingen kall til andre enn vår egen Worker** på `psalmstar.sundaysuite.app`. Ingen analyse, ingen sporing, ingen CDN-fonter, ingen tredjepartsskript. Fonter og lyd ligger i bygget.
- «Poeng regnes i Rust» gjelder fortsatt, nå via WASM.
- Ingen innlogging, ingen kontoer og ingen lagring av lyd gjelder fortsatt.

### Faser for web-versjonen

Fasene under erstatter fase 0–6 i «Faser og milepæler». Hver fase har et krav som må være oppfylt før den regnes som ferdig.

1. **W0 – Mobilmikrofon over nett (teknisk test, kort)**
   - Minimal Worker med Durable Object på en testadresse (`*.workers.dev`), en mobilside som viser tonehøyde, og en vertsside som viser kurven og måler forsinkelsen.
   - Richard tester på iPhone (Safari) og Android (Chrome), over skolens wifi, kirkas wifi og mobildata.
   - **Krav:** begge mobiltypene virker, median forsinkelse fra mobil til vert er under 250 ms, og ingen faller ut på fem minutter.
2. **W1 – Web-vert med én spiller**
   - `psalmstar-wasm`, avspilling og klokke med Web Audio, vertens mikrofon via `getUserMedia`, og `webFeed.ts`. Sangvalget og spillskjermen fra fase 1 gjenbrukes.
   - **Krav:** de tre testsangene spilles fra start til slutt i Chrome og Safari med vertens mikrofon. Poengene fra WASM er lik poengene fra de samme testene i Rust (felles testdata).
3. **W2 – Mobil som mikrofon**
   - Rom med QR og romkode, lobby, join, klokkesynk, ny tilkobling etter brudd, Wake Lock og duell med 2–4 mobiler.
   - **Krav:** fire mobiler synger samtidig gjennom en hel sang uten at noen faller ut.
4. **W3 – Sangbibliotek**
   - De frie salmene på serveren og import av egne sanger i nettleseren, med validering, rettighetsskjema og sangvalg med filter. Første pakke med 10 frie salmer.
   - **Krav:** Richard importerer en sang fra Yass i nettleseren uten å åpne koden.
5. **W4 – Alle spillmoduser:** lag mot lag, Send mikrofonen videre, turnering (4/8/16) og allsang med menighetsmåler.
6. **W5 – Humor og design:** kommentator, titler, lydeffekter, utfordringskort, kirkeglass-UI og fire animerte temaer.
7. **W6 – Produksjon:** deploy til `psalmstar.sundaysuite.app` og riggtest med en ekte gruppe. **Krav:** en hel klubbkveld kjøres uten hjelp fra utvikler.

**Senere (lokal app, ikke planlagt nå):** samme web-bygg pakkes i Tauri, med en LAN-transport bak det samme grensesnittet, uten internett. Lydkort med flere kanaler, kalibrering og pakking for macOS og Windows kommer da tilbake. Rust-lyden og `game.rs` vi allerede har, er utgangspunktet.

**Status W0 (29. des.):** Richard har prøvd testutgaven, og den virket godt. Testen på fem minutter er ikke kjørt, så kravet om at ingen faller ut, står åpent og tas i W2.

**Status W2 (29. des.):** Rom med QR og romkode, lobby, mobilapp, klokkesynk, ny tilkobling, Wake Lock, duell for 1–4 mobiler, kirkeglass-utseende og prøvelinja er bygget. Resultatet av testene står i `docs/TEST-W2.md`. Riggtest med ekte mobiler gjenstår.

**Status W3 (29. des.):** Første salme, «Den store, hvite flokk» i Griegs sats, er gått hele løypa fra noter til orgellyd og sang i spillet (`packages/noter`, `songs/`). 30. des. kom «Kirken den er et gammelt hus», «Glade jul» og «Nærmere deg, min Gud» til. Samme dag kom «Deilig er jorden» og sju engelske salmer, så det er tolv i alt. Piano og band ble prøvd og tatt ut igjen samme dag: sangene har bare orgel. Samme dag kom ti sanger til (tre norske, sju engelske), så det er 22 i alt, og «Hør utdrag» i sangvalget (siden 31. des. spilles utdraget av seg selv når en sang velges, med bryter). Deretter kom ti norske salmer fra Landstads kirkesalmebog 1893, så det er 32 i alt. Så kom tolv av de mest kjente norske salmene, blant dem «Påskemorgen slukker sorgen», «Jeg er så glad hver julekveld» og «Gud signe vårt dyre fedreland», så det er 44 i alt. Samme dag kom nytt sangvalg: liste med grupper (merkene `kjent`, `jul`, `påske`, `barn` og `engelsk` i psalmstar.json), søk, «Trekk en salme» og farge etter årstid, enklere lobby, og «Neste tur», der de som har sunget minst, står først. Gjenstår: egne sanger i nettleseren.

**Spillemåter og kveldens toppliste (30. des., Richards valg):**
- **Hver for seg** (opptil 4), **Fyll rosevinduet** (alle, opptil 30, felles poeng, én rute per linje som er minst «Bra»), **Lag mot lag** (Orgelpipene og Kirkeklokkene synger annenhver salme) og **Stafett** (opptil 12 bytter på linjene).
- I lagspill får laget **snittet** av dem som sang, så et stort lag ikke vinner på antallet. Snittene legges sammen gjennom kvelden. I stafett er sangerens egne linjer verdt 10 000 til sammen. Begge regnes i Rust.
- Topplista legger alle poeng sammen. Den lever bare i fanen på storskjermen (`sessionStorage`) og sendes ikke noe sted.
- **Ønsk en salme:** hver mobil har ett ønske om gangen (`Wish`, protokoll 5). Verten ser dem i gruppa «Ønsker» og bestemmer selv. Ønsket fjernes når salmen er sunget.

**Stabilitet (30. des.):** Plassen og poengene følger mobilen hele kvelden, også når den har vært låst lenge eller storskjermen må lage nytt rom. Stopper lyden, står sangklokka og skjermen sier fra. Feil i tegningen gir en vei tilbake, og en utdatert side ber om å bli lastet på nytt.

**Kvalitetsrunde (2. jan.):** Det som sletter noe eller avbryter en salme, må trykkes to ganger. Omkamp i turneringen erstatter poengene fra forrige forsøk. Verten tar bare imot toner fra mobiler som synger eller er med i lydsjekken. Er rommet fullt, må tilkoblinger som aldri ble med, vike. To med samme navn får nummer. «Ny romkode» ligger under «Lyd og hjelp». Nettlesertestene ligger i `e2e/`. Åpent: om poengmotoren skal kreve klarere tone, så orgelet ikke gir poeng til den som tier (tallene står i `docs/TEST-W2.md`).

**Klokke i W2:** Mellom mobil og vert er `PitchFrame.t` og `Pong.hostTime` vertens løpende klokke (`performance.now()`), ikke sangtid. Da holder synken fra sang til sang. Verten gjør tiden om til sangtid med `SongClock.songMsAtPerf`. Dette gjelder foran eldre tekst om klokker lenger ned.

### Beslutninger 29. des.: sangere, lyd og sanger

Gjelder foran eldre tekst i planen.

- **Sangere:** 2–4 i duell med hver sin notebane. Allsang med opptil 30 mobiler som fyller ett felles vindu. `MAX_PLAYERS_PER_ROOM` er 30 siden 30. des., etter bestått belastningstest med 30 simulerte mobiler (se `docs/TEST-W2.md`). Er de flere enn fire, må minst en fjerdedel av dem som høres, treffe tonen.
- **Lyd lages fra noter:** Richard leverer firstemte noter (MusicXML eller MIDI) av frie salmer. Et skript i repoet lager både lydspor og UltraStar-fil fra samme kilde, så de passer sammen uten manuell timing. Stavelsene hentes fra teksten i MusicXML; MIDI uten tekst krever at teksten legges til. Instrumentlydene må ha en lisens som tillater dette i et offentlig repo (føres i THIRD_PARTY_NOTICES).
- **Lydbilde:** bare orgel (Richards valg 30. des.). En svak melodistemme kan slås på under «Tilpass». Den lages i nettleseren av notene og er av som standard.
- **Startpakke:** 10 frie, prøvesungne salmer. Forslagslista står under «Sangbibliotek og rettigheter». Tekst, melodi, oversettelse og selve noteutgaven må være fri.
- **Rekkefølge:** én sang gjennom hele løypa først (noter → lyd → spill), før de ni andre lages.

### Veileder: slik spiller du (planlagt 29. des.)

Ingen skal trenge å lese en bruksanvisning. Veilederen ligger der spørsmålet oppstår, og alt kan hoppes over. All tekst i `content/guide.nb.json`.

1. **Lobbyen på storskjermen (W2):** tre korte steg ved siden av QR-koden, synlig mens folk blir med.
   - «Skann koden og velg et vindu.»
   - «Hold mobilen som en mikrofon.»
   - «Syng når streken treffer glasset.»
2. **Mobilen (W2):** ett kort før mikrofonen slås på, og en lydprøve etterpå: «Syng en tone, så tennes vinduet.» Slik vet alle at mikrofonen virker før sangen starter. Avslått mikrofon gir hjelp for iPhone eller Android.
3. **Prøvelinja (W2, valgfri):** én kort linje på rundt 15 sekunder uten poeng. Den viser tre ting: treff lyser, bom viser hvor stemmen ligger, og gylne noter gir mer. «Du trenger ikke synge i samme oktav.»
4. **For den som arrangerer (W5):** en side bak «Slik gjør dere» under «Lyd og hjelp», med utstyr og romoppsett (PC, storskjerm, høyttaler, avstand mellom sangerne), spillmodusene i én setning hver, og hjelp når noe ikke virker.

**Krav:** en gruppe som aldri har sett spillet, kommer i gang med første sang på under to minutter uten hjelp.

### Kostnad og drift

- Durable Objects og WebSocket-meldinger er billige ved denne bruken: fire mobiler i to timer er noen titalls tusen meldinger. Gratisplanen holder (se `worker/README.md`). Chase kjører allerede Durable Objects på samme konto.
- Deploy følger suitens regler for trygg deploy, men uten tjenestenøkkel, fordi PsalmStar ikke har noen database.

---

## Endringer 19. des. (gjelder der «Web-app først» ikke sier noe annet)

**Gjenbruk**

- `crates/encore-core` er en kopi av Encores kjerne (MIT, commit i `crates/encore-core/UPSTREAM`): UltraStar-parser (BPM-skifter, relativ modus, duett, alle notetyper, UTF-8 med Windows-1252-reserve), McLeod-tonehøyde (`PitchDetector`), tonehøydekjede (`PitchPipeline`) og poengberegning (`ScoreCalculator`, 10 000 poeng, oktavfri, combo, linjerangering).
  - Vi endrer den så lite som mulig. Nødvendige endringer føres i `crates/encore-core/PATCHES.md`, slik at vi kan hente oppdateringer.
  - PsalmStar-regler legges oppå i `crates/psalmstar-core`.
- Lydinngang og avspilling (cpal og symphonia) hentes fra `encore-audio` (MIT). Kopierte filer får en kildekommentar øverst.
- Tonehøyde og tidsstempling på mobil tar utgangspunkt i [OpenStar](https://github.com/Marcowich0/OpenStar) (Apache-2.0, `crates/detector-wasm`, `crates/capture-clock`), eller pitchy (0BSD).
- Byttepunkter for «Send mikrofonen videre» tar utgangspunkt i `generate-player-changes.ts` fra [AllKaraoke](https://github.com/Asvarox/allkaraoke) (MIT).
- **Aldri kopier GPL-kode:** UltraStar Deluxe, Vocaluxe, Performous, og aubio-avledet kode i AllKaraoke (`yin.ts`, `yinfft`). All tredjepartskode føres i `THIRD_PARTY_NOTICES.md`.

**Arkitektur**

- **Poeng regnes i Rust, ikke TypeScript.** Alle tonepakker havner uansett i Rust, fra mobil via axum og fra lydkort via cpal. Storskjermen tegner bare `HostEvent`-er fra `crates/psalmstar-protocol`.
- **Avspilling skjer i Rust** (symphonia dekoder, cpal spiller av). Lydutgangens posisjon er hovedklokka. Det fjerner forskjellen i kodekstøtte mellom webview-ene og problemet med to klokker på verten.
- **Protokolltypene defineres i Rust** (`crates/psalmstar-protocol`). TypeScript genereres med ts-rs til `packages/protocol/src/generated/`.
- **Frontend: Preact og signals**, som i SundayRec, i stedet for Svelte. PixiJS tegner spillet.
- Mobilen kan bruke samme `PitchDetector` kompilert til WASM, slik at det er én detektor overalt. Dette avgjøres i fase 0/2.

**Mobil, HTTPS og nettverk (største risiko)**

- Safari på iPhone avviser `wss://` mot selvsignert sertifikat selv etter at varselet er godtatt (dokumentert av OpenStar). Fase 0 tester derfor fire transporter:
  - (a) selvsignert sertifikat med WebSocket (ventes å feile på iPhone)
  - (b) selvsignert sertifikat med `fetch`-POST for frames og Server-Sent Events tilbake
  - (c) ekte sertifikat for et underdomene av sundaysuite.app (DNS-01), der reiseruteren peker navnet til verten
  - (d) reserve: bare kablede mikrofoner
- Mobilkoden skal ha transporten bak ett grensesnitt.
- Skole- og gjestenett har ofte klientisolasjon. **Anbefalt oppsett er en egen reiseruter.** Skolenett er noe vi tester, ikke noe vi lover.
- QR-koden peker til hjelpesiden `http://<ip>:7080`, som forklarer neste steg og sender videre.

**Tid og forsinkelse**

- Kalibreringen måler hele runden: lyd ut → høyttaler/HDMI → mikrofon. HDMI til TV kan legge til 50–200 ms.
- cpal-tidsstempler kobles eksplisitt til sangklokka. Mobiler synkroniseres med ping/pong.
- Encore bruker toleranse i hele halvtoner i `match_pitch`. «Vanskelig ±0,5» må løses i `psalmstar-core` eller som en patch.

**Arbeidsform**

- Vertens mikrofon (cpal og tonehøyde) flyttes fra fase 6 til fase 1. Kanalvalg og lydanlegg blir i fase 6.
- Fasekravene gjelder **per arbeidsstrøm**. Bare mobilarbeidet venter på fase 0. Se `docs/AGENTS.md`.


## Mål og rammer

PsalmStar er et ironisk SingStar-spill med salmer og lovsang for ungdomsklubb, tensing og klasserom. Det skal først og fremst være morsomt i sosiale lag, ikke et seriøst øvingsverktøy.

**Krav som er bestemt:**

- Ingen innlogging. Alt kjører lokalt.
- Vertsmaskinen (PC/Mac) kobles til projektor/TV og er server på lokalt wifi. Spillet må virke uten internett.
- Tre mikrofonkilder: mobil via QR-kode, mikrofon i PC-en, og lydanlegg via lydkort (flere kanaler).
- To hovedmoduser: konkurranse og inkluderende allsang, valgt før hver runde.
- Konkurransemoduser: duell, lag mot lag, send mikrofonen videre og turnering.
- Humor: overdreven kommentator (tekst og lydeffekter), kitschy kirkedesign, morsomme titler og tullete utfordringer.
- Animerte temabakgrunner bak notebjelkene. Ingen video.
- Sanger legges inn bare av Richard, som UltraStar-filer.
- Start med frie salmer. Lisensiert lovsang kommer i en senere fase.

**Ikke-mål (bygges ikke):**

- Kontoer, skylagring eller nettbaserte topplister
- Brukeropplasting eller deling av sanger
- Egen sangeditor (bruk Yass eller UltraStar Creator)
- Webkamera og video
- Vokalfjerning fra ferdige innspillinger

## Teknologivalg

Verten er en Tauri 2-app, samme stack som SundayRec (Rust og Preact). Rust tar seg av lyd, nettverk, filer og poeng, og en Preact-frontend med PixiJS tegner spillet. Mobilene trenger ingen app: de åpner en nettside som verten serverer.

| Del | Valg | Hvorfor |
| --- | --- | --- |
| Vertsapp | Tauri 2 (Rust + webview) | Kjent fra SundayRec, gir tilgang til lydkort og lokalt nettverk |
| Frontend (storskjerm og mobil) | Preact + signals + TypeScript + Vite | Samme som SundayRec, lite og raskt |
| Grafikk | PixiJS (WebGL) for notebjelker og bakgrunner | Jevn 60 fps med mange partikler og effekter |
| Lokal server | axum i Rust: HTTPS + WebSocket | Serverer mobilklienten og tar imot tonehøydedata |
| Sertifikat | Selvsignert, generert med rcgen ved første oppstart | Mobilnettlesere krever HTTPS for mikrofon |
| Lydinngang på verten | cpal (Rust), valgfri kanal per spiller | Velger kanal 1–8 på lydkort/mikser, noe webview ikke kan |
| Tonehøyde på verten | `PitchDetector` i encore-core (McLeod) | Ferdig og testet, kjører i Rust |
| Tonehøyde på mobil | pitchy eller encore-core som WASM, i AudioWorklet | Mobilen sender bare tone og volum, ikke lyd |
| Avspilling | symphonia + cpal i Rust | Lydutgangens posisjon er hovedklokka |
| QR-kode | qrcode-crate eller qrcode (npm) | Vises på lobby-skjermen |
| Lagring | JSON-filer i appens datamappe | Highscores og innstillinger lokalt, ingen database |
| Poeng og parser | encore-core + psalmstar-core (Rust) | Gjenbrukt fra Encore, testdekket |
| Tester | cargo test (Rust) og Vitest (TS) | Poengberegning og parser må være testdekket |

**Viktig prinsipp:** tonehøyden beregnes der lyden tas opp (mobil eller vert). Bare små pakker med {tid, tone, volum} sendes over nettet, aldri lydstrøm. Det holder trafikken liten og tåler dårlig wifi.

## Arkitektur

Alt kjører på én vertsmaskin. Mobiler og lydanlegg finner tonehøyden der lyden tas opp, og verten samler alt, regner poeng og viser spillet på storskjermen.

*Diagram: Verten gjør jobben, mobilene sender bare tonehøyde (arkitektur · vert, mobiler, lydanlegg og storskjerm)*

Rust-kjernen sender tonehøyde fra lydkortet til frontenden som Tauri-hendelser, med samme PitchFrame-format som mobilene bruker. Poengmotoren ser dermed ingen forskjell på mobil og kablet mikrofon.

## Sangformat og UltraStar-import

PsalmStar bruker UltraStar-formatet (.txt) uendret, så sanger laget i Yass eller UltraStar Creator virker direkte. Det PsalmStar trenger i tillegg, ligger i en egen fil `psalmstar.json` ved siden av.

**En sang er en mappe:**

```
songs/deilig-er-jorden/
  song.txt          UltraStar-fil (tekst, noter, timing)
  audio.ogg         akkompagnement (ogg eller mp3)
  cover.jpg         valgfritt
  psalmstar.json    PsalmStar-metadata
```

**Parseren skal støtte:**

- Hodetagger: `#TITLE`, `#ARTIST`, `#MP3`/`#AUDIO`, `#BPM`, `#GAP`, `#START`, `#END`, `#COVER`, `#LANGUAGE`, `#YEAR`, `#VERSION`, `#ENCODING`, `#RELATIVE`, `#DUETSINGERP1`/`#DUETSINGERP2`. Ukjente tagger tas vare på og ignoreres.
- Notelinjer: `:` vanlig, `*` gylden (dobbel poeng), `F` fri (ingen poeng), `R` og `G` rap, `-` linjeskift, `E` slutt, `P1`/`P2` duett.
- Linjeformat: `type startbeat lengde tone tekst`. Tone 0 = C4 (MIDI 60).
- Tid: `ms = GAP + beat × 60000 / (BPM × 4)`. UltraStar-BPM teller kvartslag, så deling på 4 er riktig.
- Tegnsett: UTF-8 først. Er filen ugyldig UTF-8, prøv Windows-1252, slik at æ, ø og å blir riktige i eldre filer.
- Relativ modus (`#RELATIVE:YES`) regnes om til absolutte beats ved import.

**psalmstar.json (eksempel):**

```json
{
  "id": "deilig-er-jorden",
  "category": "salme",
  "theme": "vinter-stjernehimmel",
  "difficulty": 2,
  "rights": {
    "text": "Fri (B.S. Ingemann, d. 1862)",
    "melody": "Fri (schlesisk folketone)",
    "recording": "Egen innspilling, Richard 2026",
    "license": "free"
  },
  "tags": ["jul", "kjent"]
}
```

`license` er `free` eller `licensed`. Sanger med `licensed` kan bare vises når en gyldig lisensfil for sangpakken finnes. Det låser fase 5 uten innlogging.

**Importflyt på verten:**

1. Richard drar en mappe eller zip inn i «Sangbibliotek»-skjermen.
2. Parseren validerer: lyd finnes, BPM > 0, noter i stigende rekkefølge, ingen overlapp, minst én linje.
3. Mangler `psalmstar.json`, åpnes et skjema for kategori, tema og rettigheter. Rettighetsfeltet er påkrevd.
4. Sangen kopieres til `songs/<id>/`, og en importrapport viser advarsler (f.eks. «note 34 er 3 oktaver over resten»).
5. Biblioteket indekseres på nytt og lagres som `library.json` for rask oppstart.

## Lydmotor, tonehøyde og poengberegning

Poengene følger SingStar: maks 10 000 per sang, og oktav spiller ingen rolle. Gutter og jenter kan synge samme sang i hver sin oktav og få like mye uttelling.

**Tonehøyde (likt på mobil og vert):**

- 48 kHz inn, vindu 2048 samples, hopp på ca. 20 ms.
- McLeod Pitch Method gir frekvens og klarhet (0–1). En ramme teller som sunget når klarhet > 0,8 og volum er over støygrensen.
- Frekvens regnes om til MIDI-tone: `69 + 12 × log2(f / 440)`.
- Pakke som sendes: `{ playerId, t, midi, clarity, rms }`, der `t` er tidspunkt i vertens klokke.

**Treff per ramme:**

- Avstand = korteste vei mellom tonene modulo 12 (oktavfri), altså 0–6 halvtoner.
- Toleranse etter vanskelighetsgrad: Lett ±2, Middels ±1, Vanskelig ±0,5 halvtone.
- Rap-noter (`R`, `G`) krever bare at det synges, ikke riktig tone. Frie noter (`F`) gir ingen poeng.

**Poengfordeling:**

- 9 000 poeng fordeles på alle noter etter lengde. Gylne noter teller dobbelt i vektingen.
- Note-poeng = vektet andel × andel trefframmer i noten.
- 1 000 poeng er linjebonus: hver linje gir andel etter hvor godt den ble truffet, med full bonus over 90 %.
- Combo-teller øker for hver note med over 80 % treff og nullstilles ved bom. Den gir ikke poeng, bare kommentatorreplikker og effekter.
- Rangering etter poeng: se titlene under Humor og tema.

**Tid og forsinkelse:**

- Hovedklokke: lydutgangens posisjon i Rust mens sangen spilles (se Endringer 19. des.).
- Mobilklokker synkroniseres med ping over WebSocket: 10 målinger ved tilkobling og én hvert 5. sekund, median av offset.
- Inngangsforsinkelse: standard 120 ms på mobil og 30 ms på vert. Kan kalibreres i innstillinger med en «syng tonen når lyset blinker»-test.
- Hver note får 80 ms slingringsmonn i starten, så sene innsatser ikke straffes hardt.

**Allsangmodus:**

- Alle mikrofoner bidrar. Per ramme brukes beste treff blant mikrofonene, slik at gruppa sammen fyller «Menighetsmåleren».
- Felles poengsum og felles tittel. Ingen taper.

**Kjente risikoer som må testes tidlig:**

- Akkompagnementet fra høyttalerne kan gi falske treff i mobilmikrofonen. Tiltak: støygrense som måles i 3 sekunder under nedtellingen mens musikken spiller, og klarhetskrav.
- Mobiler som står tett plukker opp hverandre i duell. Tiltak: anbefal avstand i lobbyen og bruk volumterskel relativt til egen kalibrering.

## Spillmoduser

Fem moduser deler samme sangmotor og poengberegning. Forskjellen er hvem som synger når, og hvordan poengene summeres.

| Modus | Spillere | Regler | Resultat |
| --- | --- | --- | --- |
| Duell | 2 (opptil 4 samtidig) | Alle synger hele sangen samtidig, hver med egen notebjelke | Høyest poeng vinner, med kommentar til taperen |
| Lag mot lag | 2 lag, 2–8 per lag | Lagene bytter sanger per vers eller per sang; én aktiv mikrofon per lag | Sum av lagets poeng |
| Send mikrofonen videre | 2–10 i étt lag eller to lag | «NESTE!» og navn vises 3 sekunder før bytte; byttepunkt hver 2.–4. linje, tilfeldig | Individuelle poeng per linje, kveldens MVP |
| Turnering | 4, 8 eller 16 spillere eller lag | Utslagsrunder med duell, trekking og tabell på skjermen | Vinner får tittelen «Kveldens Kantor» |
| Allsang | Alle | Alle mikrofoner synger sammen, felles måler | Felles poeng og tittel, ingen taper |

**Utfordringskort (valgfritt i alle konkurransemoduser):**

- Kan slås av og på før runden. Et kort trekkes før hver sang eller hvert vers.
- Kortet vises stort med lydeffekt og gjelder den som synger. Det endrer ikke poengberegningen, unntatt der det står.
- Startpakke på 20 kort, se Humor og tema.

**Spillere uten konto:**

- Navn skrives på mobilen ved tilkobling, eller på verten for kablede mikrofoner.
- Hver spiller velger farge og en ikon-avatar (orgel, due, kirkeklokke, fisk, lysestake osv.).
- Topplister lagres lokalt per sang og nullstilles fra innstillinger.

## Humor og tema

Humoren er selvironi om kirkekultur, ikke om troen: orgel, kirkekaffe, overhead-lysark, lovsangsklisjeer og menighetsliv. All tekst ligger i JSON-filer, så Richard kan skrive og bytte replikker uten å røre koden.

**Regel for tekst (29. des.):** Vi ler av oss selv og kirkekaffen, aldri av bønn, lovprisning eller tro. Ingen opphøyes: ingen er engel, legende eller «slår» noen. Bibelsitater gjengis ordrett med henvisning, og spøken står utenfor sitattegnene. Foreløpig brukes 1930-oversettelsen; nyere oversettelser krever avklaring med Bibelselskapet.

**Kommentator (tekst og lydeffekter):**

- Hendelser som trigger replikker: sangstart, combo 5/10/20, tre bom på rad, gylden note truffet, perfekt linje, stillhet over 4 sekunder, ledelsesskifte i duell og sangslutt.
- Replikken vises som en snakkeboble fra en kitschy figur nederst i hjørnet (en orgelpipe med briller) i 2,5 sekunder. Maks én replikk hvert 6. sekund.
- Tilfeldig valg blant replikker per hendelse, uten gjentakelse i samme sang.
- Fil: `content/commentary.nb.json` med struktur `{ hendelse: [replikker] }`.

Eksempler på replikker:

- Combo 10: «Nå hørte de deg helt ned på kirkekaffen.»
- Tre bom: «Organisten har lagt seg ned på gulvet.»
- Stillhet: ««Å tie har sin tid.» Men ikke akkurat nå! (Forkynneren 3,7)»
- Gylden note: «Der satt den! Organisten smiler i speilet.»
- Ledelsesskifte: «Nå bytter dere plass på benken.»

**Lydeffekter (egne opptak eller CC0):**

- Orgelakkord ved sangstart og slutt
- Kirkeklokke ved combo
- Englekor-«aaah» ved gylden note
- Hostende menighet ved stillhet
- Kollektbaug-rasling ved poengtelling
- Applaus av ulik styrke etter poeng

**Titler etter poeng (`content/titles.nb.json`):**

| Poeng | Tittel |
| --- | --- |
| 0–1 999 | Kirkerotte |
| 2 000–3 999 | Kaffekoker på kirkekaffen |
| 4 000–5 499 | Klokker |
| 5 500–6 999 | Korist |
| 7 000–7 999 | Forsanger |
| 8 000–8 999 | Kantor |
| 9 000–9 599 | Kordirigent |
| 9 600–10 000 | Domkantor |

**Utfordringskort (den første ideen; bygd som spillemåten Party, tekstene ligger i `content/party.nb.json`):**

- Syng som om kirka har ti sekunders etterklang: langsomt og høytidelig.
- Operavibrato på hver eneste tone.
- Hviskerunde: lavt volum, poeng teller likevel.
- Stå på ett bein hele sangen.
- Lovsangsleder-modus: si «kom igjen, alle sammen!» mellom versene.
- Dirigentrunde: dirigér de andre mens du synger.
- Dobbel poeng på refrenget (eneste kort som endrer poeng).
- Bytt mikrofon med motstanderen midt i sangen.

**Kitschy kirkedesign:**

- Fargepalett fra kirkeglass: dyp blå, rubinrød, smaragdgrønn og gull på mørk bakgrunn.
- Notebjelker som glassmaleri-segmenter med gull-kant. Truffet del lyser opp.
- Menyer som overhead-lysark på en prosjektor med litt skjev vinkel og støvkorn.
- Overskrifter i en gotisk tittelskrift (f.eks. UnifrakturMaguntia, OFL) og brødtekst i en lesbar sans.
- Animerte temabakgrunner i PixiJS: stjernehimmel (jul), solnedgang over fjord (sommer), kirkeinteriør med lys, 90-talls lovsangsbakgrunn med lysstråler og due. Hver sang peker på ett tema i `psalmstar.json`.

## Skjermer og brukerflyt

Verten styres med mus og tastatur av arrangøren. Mobilene brukes bare til å bli med og synge.

**En typisk kveld:**

1. Arrangøren starter PsalmStar på PC-en. Tittelskjerm med orgelbrus.
2. Lobby: QR-kode og adresse (f.eks. `https://192.168.1.20:7443`) vises stort. Ungdommene skanner, godtar sertifikatvarselet én gang, gir mikrofontilgang og skriver navn.
3. Arrangøren kobler eventuelle kablede mikrofoner til spillere (kanal 1, kanal 2 osv.).
4. Modusvalg: Duell, Lag mot lag, Send mikrofonen videre, Turnering eller Allsang. Utfordringskort av/på. Vanskelighetsgrad.
5. Sangvalg: rutenett med cover, filter på kategori og tema, «Tilfeldig salme»-knapp.
6. Nedtelling med utfordringskort og 3 sekunders støymåling.
7. Spill: notebjelker, tekst med markør, spillerfelt med poeng og combo, kommentatorboble.
8. Resultat: poeng, tittel, applaus og topplisteplass. Videre til neste sang eller turneringstabell.

**Vertsskjermer:**

- Tittel
- Lobby (spillere, mikrofoner, QR)
- Modusvalg
- Sangvalg
- Nedtelling og utfordring
- Spill
- Resultat
- Turneringstabell
- Sangbibliotek (import, rettigheter, slett)
- Innstillinger (lydinngang, forsinkelseskalibrering, nettverksport, nullstill topplister)

**Mobilskjermer:**

- Bli med: navn, farge, avatar og knapp for mikrofontilgang
- Venter: «Gjør deg klar, du synger snart», eller «Du er med i allsangen»
- Synger: stor farget flate med volummåler og liten tonekurve, så de ser at mikrofonen virker. Skjermen holdes våken (Wake Lock API).
- Resultat: egen poengsum og tittel

**Feilsituasjoner som må håndteres:**

- Mobilen mister nettet: spilleren vises grå, sangen fortsetter, og mobilen kobler til igjen automatisk med samme spiller-id.
- Mikrofontilgang avslått: tydelig instruks for iPhone og Android.
- Ingen HTTPS-tillit: egen hjelpeside på `http://<ip>:7080` som forklarer sertifikatvarselet og lenker videre.

## Mappestruktur og datamodell

Ett monorepo med to frontends (storskjerm og mobil). Format, poeng og protokoll ligger i Rust-crater. TypeScript-typene genereres fra Rust.

```
psalmstar/
  CLAUDE.md
  THIRD_PARTY_NOTICES.md
  Cargo.toml             Cargo-workspace
  crates/
    encore-core/         kopi av Encores kjerne (MIT): parser, tonehøyde, poeng
    psalmstar-core/      PsalmStar-regler: poengøkt, titler, moduser, psalmstar.json, falsk sanger
    psalmstar-protocol/  alle meldingstyper (mobil ↔ vert, Rust → storskjerm), genererer TS
  src-tauri/
    src/
      lib.rs
      audio/             cpal-inngang, kanalvalg, avspilling (symphonia), klokke
      server/            axum: HTTPS/HTTP, mobiltransport, klokkesynk, statiske filer
      library.rs         import, validering, library.json
  packages/
    protocol/            genererte TS-typer (src/generated/) + små hjelpere
  apps/
    host/                Preact storskjerm (PixiJS-scener, skjermer, kommentator)
    phone/               Preact mobilklient (AudioWorklet + tonehøyde)
  content/
    commentary.nb.json
    titles.nb.json
    party.nb.json
    themes/
    sfx/
  songs-dev/             syntetiske testsanger for utvikling
  docs/
    PLAN.md
    AGENTS.md            arbeidsstrømmer og briefer
```

**Kjernetyper.** Typene under var utkastet. Gjeldende typer ligger i `crates/psalmstar-protocol/src/lib.rs` (protokoll) og `crates/encore-core/src/ultrastar/model.rs` (sang):

```ts
type NoteType = "normal" | "golden" | "freestyle" | "rap" | "goldenRap";

interface Note {
  type: NoteType;
  startBeat: number;
  lengthBeats: number;
  pitch: number;      // MIDI
  text: string;
  startMs: number;    // utregnet
  endMs: number;
}

interface Line { notes: Note[]; startMs: number; endMs: number; }

interface Song {
  id: string;
  meta: Record<string, string>;  // alle #TAGGER
  title: string;
  artist: string;
  bpm: number;
  gapMs: number;
  tracks: Line[][];              // [P1] eller [P1, P2] ved duett
  psalmstar: PsalmStarMeta;
}

interface PitchFrame {
  playerId: string;
  t: number;         // ms i vertens sangklokke
  midi: number | null;
  clarity: number;
  rms: number;
}

interface Player {
  id: string;
  name: string;
  color: string;
  avatar: string;
  source: { kind: "phone" } | { kind: "host"; device: string; channel: number };
  latencyMs: number;
}
```

**Protokoll (JSON, `crates/psalmstar-protocol`). Transporten er WebSocket eller fetch/SSE, se fase 0:**

| Retning | Melding | Innhold |
| --- | --- | --- |
| Mobil → vert | `join` | navn, farge, avatar, tidligere spiller-id |
| Vert → mobil | `welcome` | spiller-id, lobbystatus |
| Begge veier | `ping` / `pong` | tidsstempler for klokkesynk |
| Vert → mobil | `state` | lobby, venter, synger, resultat |
| Vert → mobil | `arm` | start om X ms, kalibrer støy |
| Mobil → vert | `frames` | 5 `PitchFrame` per pakke (ca. 10 pakker i sekundet) |
| Vert → mobil | `result` | poeng, tittel, plassering |

**Lagring:** `library.json`, `highscores.json` og `settings.json` i Tauri sin app-datamappe. Sangene ligger i `~/PsalmStar/songs/`, slik at Richard lett kan sikkerhetskopiere dem.

## Faser og milepæler

Syv faser. Hver fase slutter med et krav som må være oppfylt før neste starter. Fase 0 er en teknisk test, fordi mobilmikrofon over lokalt nett er det største usikkerhetsmomentet.

1. **Fase 0 – Teknisk test (1–2 kvelder)**
   - Minimal axum-server med selvsignert sertifikat og en side som leser mikrofonen og viser tonehøyde.
   - Test på iPhone (Safari) og Android (Chrome) over skolens og kirkas wifi.
   - Test transport (a)–(c) fra «Endringer 19. des.» og klientisolasjon på skolens nett, kirkas nett og egen reiseruter.
   - Krav: minst én transport virker på både iPhone og Android, og forsinkelsen fra mobil til vert er under 150 ms. Feiler iPhone på alle, velg reserve (d): vertens egen mikrofon og lydanlegg som hovedløsning.
2. **Fase 1 – Kjerne og én spiller**
   - encore-core inn i `crates/`, PsalmStar-regler i `psalmstar-core` med tester.
   - Tauri-vert som spiller av lyd i Rust og tegner notebjelker og tekst i PixiJS.
   - Vertens standardmikrofon via cpal og `PitchDetector` som eneste inngang.
   - Krav: tre testsanger kan spilles fra start til slutt, og poengtestene passerer.
3. **Fase 2 – Mobil som mikrofon**
   - Lobby med QR, join, klokkesynk, `frames`, ny tilkobling etter brudd og Wake Lock.
   - Duell med 2–4 mobiler.
   - Krav: fire mobiler synger samtidig i en hel sang uten at noen faller ut.
4. **Fase 3 – Sangbibliotek og import**
   - Import av mappe og zip, validering, rettighetsskjema, sangvalgskjerm med filter.
   - Første pakke med 10 frie salmer (se Sangbibliotek og rettigheter).
   - Krav: Richard importerer en ny sang fra Yass uten å åpne koden.
5. **Fase 4 – Alle spillmoduser**
   - Lag mot lag, Send mikrofonen videre, Turnering (4/8/16) og Allsang med menighetsmåler.
   - Krav: en hel klubbkveld kan kjøres med turnering fra trekning til vinner.
6. **Fase 5 – Humor og design**
   - Kommentator, titler, lydeffekter, utfordringskort, kirkeglass-UI og fire animerte temaer.
   - Krav: testkveld med ungdommer. Noter hvilke replikker som får latter, og bytt ut resten.
7. **Fase 6 – Lydanlegg og pakking**
   - Kanalvalg per spiller (f.eks. trådløse mikrofoner via Qu-5 over USB), kalibrering av hele runden ut → inn.
   - Tauri-bygg for macOS og Windows, ikon og installasjonsveiledning.
   - Støtte for lisensfil som låser opp `licensed`-sangpakker (forberedelse til lovsang).
   - Krav: PsalmStar installeres på en ny PC og kjøres med trådløse mikrofoner på under 10 minutter.

## Sangbibliotek og rettigheter

Første pakke er 10 salmer der tekst og melodi er fri, med akkompagnement som Richard spiller inn selv. Opphavsretten i Norge varer i 70 år etter at forfatter, komponist og eventuell oversetter er døde. Nyere revisjoner av salmetekster kan være beskyttet selv om originalen er fri, så sjekk alltid den konkrete versjonen du bruker.

**Forslag til startpakke (sjekk teksten i utgaven du bruker):**

| Sang | Tekst | Melodi | Passer til |
| --- | --- | --- | --- |
| Den store hvite flokk | H.A. Brorson | Folketone fra Heddal | Allsang, Telemark-stolthet |
| Mitt hjerte alltid vanker | H.A. Brorson | Folketone | Jul, duell |
| Her kommer dine arme små | H.A. Brorson | J.A.P. Schulz | Jul |
| Jeg er så glad hver julekveld | Marie Wexelsen | Peder Knudsen | Jul, lett nivå |
| Deilig er jorden | B.S. Ingemann | Schlesisk folketone | Avslutning |
| Kirken den er et gammelt hus | N.F.S. Grundtvig | L.M. Lindeman | Kirkekitsch-tema |
| Amazing Grace | John Newton | Tradisjonell | Engelsk, duell |
| Holy, Holy, Holy | Reginald Heber | J.B. Dykes | Engelsk, vanskelig nivå |
| O Come, All Ye Faithful | J.F. Wade, overs. F. Oakeley | J.F. Wade | Engelsk, jul |
| Nearer, My God, to Thee | Sarah F. Adams | Lowell Mason | Engelsk, ironisk drama |

**Rutine for hver sang:**

1. Fyll ut rettighetsfeltene i `psalmstar.json` med navn og dødesår for tekst, melodi og oversettelse.
2. Spill inn eget akkompagnement uten vokal, gjerne med en svak melodistemme som støtte.
3. Lag UltraStar-filen i Yass: legg stavelser på tidslinjen og juster tonehøyde etter salmeboka.
4. Importer og test med to sangere før sangen havner i pakken.

**Lisensiert lovsang (senere fase):**

- Ekte innspillinger fra plateselskap brukes ikke. Lag egne innspillinger.
- Tekst og melodi krever avtale med rettighetshaver eller forlag. CCLI-lisensen dekker bruk i gudstjenester, ikke et spill.
- Egne innspillinger av beskyttede sanger krever også lisens for innspilling (via Tono/NCB i Norden).
- Lisensierte sanger leveres som låste sangpakker med lisensfil, slik at spillet fortsatt ikke trenger innlogging.
- Start med én norsk lovsangsforfatter eller ett forlag som pilot, før større internasjonale navn.

## Startprompt og CLAUDE.md for Claude Code

Gjeldende `CLAUDE.md` ligger i repoets rot. Arbeidsstrømmer og briefer for agentene står i `docs/AGENTS.md`.
