# Test av W2 – mobil som mikrofon

## Automatisk test 29. des. (lokalt, hodeløs Chrome mot `wrangler dev`)

| Test | Resultat |
| --- | --- |
| Fire simulerte mobiler, sang på 5 min 9 s | Ingen brudd. 14 601 målinger per mobil. Riktig sang ga 9 324–9 350 poeng, så klokkesynken holder |
| Fire ekte mobilsider med falsk mikrofon, samme sang samtidig i et annet rom | Ingen brudd. Alle fikk resultat |
| Bilder på storskjermen | 60 per sekund, lengste stopp 17 ms |
| Brudd på 1,5–2 s midt i sangen | Mobilen kommer tilbake av seg selv. Den med 1,5 s brudd mistet ikke poeng |
| Storskjermen lastet på nytt åtte ganger | Samme romkode, og alle tilbake på under ett sekund hver gang |
| «Syng igjen», avbryt, fjern spiller, duett, prøvelinja | Virker |

## Belastningstest 30. des. (lokalt, 30 simulerte mobiler i «Fyll rosevinduet»)

| Måling | 30 mobiler | 4 mobiler |
| --- | --- | --- |
| Tonemålinger sendt / mottatt | 28 891 / 28 891 | 3 859 / 3 859 |
| Brudd | 0 | 0 |
| Lengste svartid | 12 ms | 6 ms |
| Bilder per sekund på storskjermen (to runder à 14 s) | 60, ingen hakk | 60, ingen hakk |
| Arbeid i nettleseren | 19 % | 10 % |

Alt gikk på samme maskin, så ekte Wi-Fi med 30 mobiler er ikke prøvd.

Dette er ikke testet: ekte iPhone og Android, ekte stemmer, ekte Wi-Fi, Safari på storskjermen, og ekko fra høyttalerne.

## Riggtest med ekte mobiler

Trengs: PC med storskjerm og høyttaler, fire mobiler (minst én iPhone og én Android), Chrome på PC-en.

1. Åpne siden på PC-en. Alle skanner QR-koden, skriver navn, velger vindu og slår på mikrofonen.
2. Lydprøven: vinduet skal lyse når du synger. Noter mobiler som ikke reagerer.
3. Trykk «Prøv en linje». Stemmer den hvite streken med det du synger?
4. Syng «Duetten» eller «Skalaen» med alle fire, og bruk «Syng igjen» til det har gått fem minutter. Ingen skal falle ut, og ingen skjerm skal slukke.
5. Lås en mobil i ti sekunder midt i en sang. Den skal komme tilbake.
6. Slå av Wi-Fi på en mobil i noen sekunder. Den skal komme tilbake.
7. Last storskjermen på nytt i lobbyen. Alle skal bli værende i rommet.

## Spillemåter, ønsker og toppliste

1. Ønsk hver deres salme på mobilen. Alle skal stå i «Ønsker» på storskjermen, og forsvinne når de er sunget.
2. Fyll rosevinduet med alle (opptil 30). Er det for lett eller for vanskelig når mange synger? Noter hvor mange dere var, og hvor mange ruter som ble tent.
3. Stafett med minst fire. Rekker dere å ta over når skjermen teller ned? Se om mobilen sier «Din tur» i tide.
4. Lag mot lag, to salmer. Lagene skal bytte på av seg selv.
5. Slå på «Melodistemme» under «Tilpass» og syng en ukjent salme. Hjelper den? Hører mobilene den, så tause mobiler får poeng?
6. Lås en mobil i fem minutter mellom to salmer. Den skal få plassen og poengene sine tilbake.
7. Trykk «Avslutt kvelden». Poengene skal være summen av alt dere har sunget.

## Party

1. To lag med minst seks mobiler. Skjønner alle hvilket lag de er på, og rekker dere å lese «Snart» på skjermen?
2. Alle mot alle med tre eller fire. Kommer «Din tur» i tide i vekselsang, kirkebytte og loddtrekning?
3. Er 20 sekunder passe for hver utfordring, eller blir det for mye?
4. Avstemningen etter en måte å synge på: Stemmer folk før de 20 sekundene er gått?

## Kort versjon og potpurri

1. Velg «Kort versjon» og syng en salme. Hører dere hvor det er klippet, like før siste tone?
2. Lag et potpurri med tre barnesanger. Er seks sekunder mellom sangene passe? Hjelper nedtellingen (3–2–1)? Skjønner alle når de skal begynne å synge igjen?
3. Prøv sanger i svært ulikt tempo etter hverandre. Låter overgangen naturlig?

## Solo

Trykk «Syng solo uten mobil» i lobbyen. Prøv med og uten hodetelefoner, i Chrome og Safari.

- [ ] Vinduet lyser når du synger, og «Vi hører deg!» kommer.
- [ ] Syng samme salme to ganger. Andre gang står det hvor du ligger mot rekorden etter hver linje.
- [ ] Rekorden står i sangvalget, også etter at siden er lastet på nytt.
- [ ] Uten hodetelefoner: hvor mange poeng gir orgelet alene når du er stille?
  Simulert 2. jan. (rene lydfiler, rom-etterklang, ikke ekte mobiler): en taus mobil som hører
  orgelet, får 20–60 av 100 poeng, og 40–45 i midten. Høres orgelet svært svakt, er det nær 0.
  En fast klarhetsgrense på 0,70 omtrent halverer det og koster bare de svakeste og mest pustende
  stemmene 10–15 poeng. Grensen 0,80 gir under 10 poeng, men da kan en pustende stemme få null.
  En port etter volumet i forspillet ble forkastet: prat før salmen gjør den for streng.

## Turnering og kommentator

1. Velg «Turnering» under «Hva vil dere gjøre?» med minst tre med. Trekk kampene og syng fram til en vinner.
2. Får de to neste beskjed på mobilen i tide?
3. Lukk siden på en mobil som skal synge. «Meld av» skal sende den andre videre.
4. Syng en kamp om igjen med «Syng igjen». Bare det siste resultatet skal gjelde.
5. Legger dere merke til kommentatoren øverst til venstre? Kommer replikkene for ofte eller for sjelden (høyst hvert tolvte sekund)?

## Replikker, quiz og priser

1. Går tøys og bibelvers på skift øverst til venstre? Rekker dere å lese dem mens dere synger?
2. Er tonen passe frekk for gruppa? Tekstene ligger i `content/commentary.nb.json`, `dom.nb.json` og `kunngjoringer.nb.json`.
3. Syng to salmer. Quizen skal komme av seg selv når dere trykker «Ny sang». Er ett sitat passe, og er 250 poeng passe bonus?
   Velg også «Quiz» under «Hva vil dere gjøre?». Rekker alle å svare på 20 sekunder? Er noen sitater for lette?
   Kunngjøringene ruller nederst i lobbyen. Går de passe fort?
4. Trykk «Avslutt kvelden» og «Del ut prisene». Ler dere, også den som får «Mest høykirkelige bom»?

## Etter kvalitetsrunden 2. jan.

- [ ] iPhone: lås skjermen midt i en salme og lås opp. Mikrofonen skal komme tilbake, eller mobilen skal si fra
- [ ] iPhone: ta imot en samtale midt i en salme, og gå tilbake til spillet
- [ ] iPad som storskjerm med ringebryteren på lydløs: orgelet skal høres
- [ ] Safari på en skole-Mac, både som storskjerm og i solo
- [ ] Åpne spillet i to faner på samme mobil: bare den siste er med
- [ ] «Ny romkode» under «Lyd og hjelp»: de gamle mobilene må skanne på nytt, og poengene er der fortsatt

## Lydsjekken med ekte utstyr

Ta lydsjekken og syng én salme med hvert oppsett: PC-høyttaler, TV eller projektor, Bluetooth og bil (ikke under kjøring for føreren).
Noter om alle vinduene ble tent, om teksten følger musikken, og hvor mye du måtte justere med «Tidligere» og «Senere».

Skriv ned: mobiltype, om noen falt ut, og om streken henger etter sangen.

## Lokalt på utviklermaskinen

`pnpm build`, så `pnpm --filter @psalmstar/worker build` og `pnpm --filter @psalmstar/worker dev`, og åpne http://localhost:8787. Ikke kjør `pnpm test:worker` samtidig: den bygger sidene på nytt og starter serveren om.
