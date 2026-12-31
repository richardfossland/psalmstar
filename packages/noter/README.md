# Noter til sang

Lager en ferdig sang av noter og tekst. Samme noter gir både lyden og sangfila, så de går alltid i takt.

    pnpm lag:sang den-store-hvite-flokk

- Inn: `noter/sanger/<id>.json` (tekst, tempo, rettigheter) og ABC-fila den peker på.
- Ut: `songs/<id>/` med `song.txt`, `audio.mp3`, `psalmstar.json` og `orgel.json` (toneart, tempo og hvor versene slutter, til kort versjon og potpurri). Rediger ikke disse for hånd.

Trenger `ffmpeg`. Sangen kommer med i spillet av seg selv ved neste bygg.

## Slik skrives teksten

Én linje per linje på skjermen. Bindestrek deler ord i stavelser (`sto-re`), og `*` foran en stavelse gir gylden tone. Hver stavelse får én tone, eller flere når notene er bundet sammen med bue eller bjelke. Har teksten flere stavelser enn notene, setter du `+` foran stavelsen som skal dele tone med den før (`hel-+li-ge`). En enslig `=` er en tone orgelet spiller alene. Skriptet stopper hvis antallet stavelser ikke passer til notene.

Slutter satsen med et merket forspill (`!sintro!` i ABC-fila), brukes det som forspill. Slå det av med `"forspill": false`.

## Filene

- `abc.mjs` leser notene. Tegn den ikke kjenner, gir feil.
- Står to stemmer på én linje (`[EG]`), heter den øverste som linja (`S1`) og den nederste `S1b`.
- `stemmer.mjs` legger alt, tenor og bass under en melodi med besifring. Brukes når ABC-fila bare har én stemme.
- `overgang.mjs` lager overgangen mellom to sanger i et potpurri. Den kjøres i nettleseren.
- `sang.mjs` legger teksten på melodien og skriver UltraStar-fila.
- `orgel.mjs` er orgelet: sinuskurver, ingen samplinger. Melodien får en ekstra stemme så den er lett å følge.

## Fanfaren til lydsjekken

`node packages/noter/src/lydsjekk.mjs` lager `apps/host/src/web/lydsjekk/fanfare.mp3` og `fanfare.json` (tonene som skal kjennes igjen). Egen melodi og egen lyd. Kjør testene etterpå: `lydsjekk.test.ts` prøver den med støy, ekko og forsinkelse.
