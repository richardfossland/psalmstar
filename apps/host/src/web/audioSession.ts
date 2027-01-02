/** iPad og iPhone som storskjerm: uten dette tier lyden når ringebryteren står på lydløs. Kalles før
 *  lydkonteksten lages. Med mikrofonen på må typen tillate opptak. */
export function audioSession(mic = false): void {
  const s = (navigator as { audioSession?: { type: string } }).audioSession;
  if (s) s.type = mic ? "play-and-record" : "playback";
}
