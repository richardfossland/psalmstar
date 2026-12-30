// Lager en ferdig sang av noter og tekst: `pnpm lag:sang den-store-hvite-flokk`
//   inn: noter/sanger/<id>.json (tekst, tempo, rettigheter) og ABC-fila den peker på
//   ut:  songs/<id>/song.txt, audio.mp3 (orgel), piano.mp3, band.mp3 og psalmstar.json
// Trenger ffmpeg. Samme noter gir både lyd og sangfil, så de går alltid i takt.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseAbc } from "./abc.mjs";
import { bassPart, drumPart, pianoPart } from "./arrangement.mjs";
import { renderBand } from "./band.mjs";
import { renderOrgan, toWav } from "./orgel.mjs";
import { buildSong, toUltraStar } from "./sang.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
/** Stillhet før første tone. */
const LEAD_SEC = 1;
/** Etterklang etter siste tone. */
const TAIL_SEC = 3.5;
/** Orgelet slipper så lenge før neste tone på samme tangent, og ved hver pust. */
const REPEAT_SEC = 0.05;
const BREATH_SEC = 0.16;

const id = process.argv[2];
if (!id || !/^[a-z0-9-]+$/.test(id)) {
  console.error("Bruk: pnpm lag:sang <id>, der noter/sanger/<id>.json finnes");
  process.exit(1);
}
const spec = JSON.parse(readFileSync(join(root, "noter/sanger", `${id}.json`), "utf8"));
const abc = parseAbc(readFileSync(join(root, "noter", spec.noter), "utf8"));
const song = buildSong(abc, spec);

const sec = (q) => LEAD_SEC + (q * 60) / spec.tempo;
const isBreath = (q) => song.phrases.some((p) => Math.abs(p - q) < 1e-6);
const notes = song.notes.map((n) => {
  const end = n.start + n.dur;
  const repeats = song.notes.some((m) => m.voice === n.voice && m.midi === n.midi && Math.abs(m.start - end) < 1e-6);
  const cut = isBreath(end) ? BREATH_SEC : repeats ? REPEAT_SEC : 0;
  return { voice: n.voice, midi: n.midi, startSec: sec(n.start), endSec: sec(end) - cut };
});
const seconds = sec(song.length) + TAIL_SEC;
const timed = (part) => part.map((n) => ({ ...n, startSec: sec(n.start), endSec: sec(n.start + (n.dur ?? 0)) }));
const drums = timed(drumPart(song));
/** Fil → lyd. Orgelet er sangens faste lyd (`#MP3`), de andre velges i sangvalget. */
const sounds = {
  audio: ["128k", () => renderOrgan(notes, { seconds, melody: spec.melodi, bass: spec.bass })],
  piano: ["96k", () => renderBand({ piano: timed(pianoPart(song, spec, { withBass: false })) }, { seconds })],
  band: ["96k", () => renderBand({ piano: timed(pianoPart(song, spec, { withBass: true })), bass: timed(bassPart(song, spec)), drums }, { seconds })],
};

const out = join(root, "songs", id);
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "psalmstar-"));
try {
  for (const [name, [bitrate, render]] of Object.entries(sounds)) {
    writeFileSync(join(tmp, "a.wav"), toWav(render()));
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", join(tmp, "a.wav"), "-c:a", "libmp3lame", "-b:a", bitrate, "-map_metadata", "-1", join(out, `${name}.mp3`)]);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
writeFileSync(
  join(out, "song.txt"),
  toUltraStar(song, { tittel: spec.tittel, artist: spec.artist, lyd: "audio.mp3", tempo: spec.tempo, startMs: LEAD_SEC * 1000 }),
);
writeFileSync(join(out, "psalmstar.json"), `${JSON.stringify({ id, ...spec.meta }, null, 2)}\n`);
console.log(`${id}: ${sec(song.length).toFixed(0)} s, ${song.lines.length} linjer, ${song.lines.flat().length} toner`);
