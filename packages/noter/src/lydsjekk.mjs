// Lager fanfaren til lydsjekken: `node packages/noter/src/lydsjekk.mjs`. Trenger ffmpeg.
// Storskjermen spiller den, og hver mobil finner tonene igjen for å måle forsinkelsen (`sync_check.rs`).
// Tonene hopper mye og er ulike lange, så fanfaren passer bare på ett sted i tid. De ligger
// der både små høyttalere og mobilmikrofoner er gode. Egen melodi.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderOrgan, toWav } from "./orgel.mjs";

const LEAD_MS = 100;
/** [MIDI-tone, varighet i ms] */
const TUNE = [
  [67, 280], [72, 200], [76, 440], [71, 220], [74, 340], [69, 200], [77, 400], [72, 260],
  [79, 480], [74, 200], [76, 280], [71, 360], [67, 220], [72, 620],
];
let at = LEAD_MS;
/** Tonene som skal kjennes igjen. */
export const NOTES = TUNE.map(([midi, ms]) => ({ midi, startMs: at, endMs: (at += ms) }));
/** Sluttakkorden er bare til pynt, og måles ikke. */
const END = [48, 60, 64, 67, 72];
const END_MS = 1100;

/** Lyden, med lite romklang så tonene ikke flyter over i hverandre. */
export function renderFanfare() {
  const notes = NOTES.map((n) => ({ voice: "s", midi: n.midi, startSec: n.startMs / 1000, endSec: n.endMs / 1000 - 0.04 }));
  for (const midi of END) notes.push({ voice: "a", midi, startSec: at / 1000, endSec: (at + END_MS) / 1000 });
  return renderOrgan(notes, { seconds: (at + END_MS) / 1000 + 0.8, melody: "s", bass: "b", wet: 0.05 });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/host/src/web/lydsjekk");
  const tmp = mkdtempSync(join(tmpdir(), "psalmstar-"));
  try {
    writeFileSync(join(tmp, "a.wav"), toWav(renderFanfare()));
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", join(tmp, "a.wav"), "-c:a", "libmp3lame", "-b:a", "128k", "-map_metadata", "-1", join(out, "fanfare.mp3")]);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  writeFileSync(join(out, "fanfare.json"), `${JSON.stringify(NOTES, null, 1)}\n`);
  console.log(`Fanfare: ${((at + END_MS) / 1000).toFixed(1)} s, ${NOTES.length} toner`);
}
