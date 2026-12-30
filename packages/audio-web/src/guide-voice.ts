// Svak melodistemme oppå orgelet, til hjelp for dem som ikke kan salmen. Lages av notene i sangen, på samme
// lydklokke som avspillingen, så den alltid ligger likt. Én myk tone om gangen, som en nynnende stemme.

export interface GuideNote {
  startMs: number;
  endMs: number;
  midi: number;
}

export interface GuideStep {
  /** Sekunder fra sangens start. */
  from: number;
  to: number;
  hz: number;
}

const ATTACK_SEC = 0.04;
const RELEASE_SEC = 0.07;
/** Styrken på stemmen. Orgelet er omtrent fem ganger så sterkt. Sterkere stemme gir en taus mobil ved
 *  høyttaleren gratis treff (målt: 0,13 ga 54 % mot 29 % uten stemme i «Alltid freidig», 0,045 ga 37 %). */
const GUIDE_LEVEL = 0.045;

/** Notene i rekkefølge, uten overlapp, så én stemme kan synge dem. */
export function guideSteps(notes: readonly GuideNote[]): GuideStep[] {
  const sorted = [...notes].filter((n) => n.endMs > n.startMs).sort((a, b) => a.startMs - b.startMs);
  return sorted.map((n, i) => ({
    from: n.startMs / 1000,
    to: Math.min(n.endMs, sorted[i + 1]?.startMs ?? Infinity) / 1000,
    hz: 440 * 2 ** ((n.midi - 69) / 12),
  }));
}

/** Legger hele stemmen klar. `at` er lydtiden da sangen starter. Gir en funksjon som stopper den. */
export function playGuide(ctx: BaseAudioContext, notes: readonly GuideNote[], at: number, level = GUIDE_LEVEL): () => void {
  const steps = guideSteps(notes);
  const last = steps.at(-1);
  if (!last) return () => {};
  const env = new GainNode(ctx, { gain: 0 });
  env.connect(ctx.destination);
  // Grunntone og litt oktav, uten de lyse overtonene orgelet har.
  const voices = ([[1, 1], [2, 0.22]] as const).map(([ratio, share]) => {
    const osc = new OscillatorNode(ctx, { type: "sine" });
    const gain = new GainNode(ctx, { gain: share });
    osc.connect(gain).connect(env);
    for (const s of steps) osc.frequency.setValueAtTime(s.hz * ratio, at + s.from);
    osc.start(at);
    osc.stop(at + last.to + RELEASE_SEC);
    return osc;
  });
  for (const s of steps) {
    const long = s.to - s.from;
    const release = Math.min(RELEASE_SEC, long / 3);
    env.gain.setValueAtTime(0, at + s.from);
    env.gain.linearRampToValueAtTime(level, at + s.from + Math.min(ATTACK_SEC, long / 3));
    env.gain.setValueAtTime(level, at + s.to - release);
    env.gain.linearRampToValueAtTime(0, at + s.to);
  }
  return () => {
    for (const v of voices) v.disconnect();
    env.disconnect();
  };
}
