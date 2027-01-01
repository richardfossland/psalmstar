// Brukertekst på storskjermen. Selve teksten ligger i content/ui.nb.json, så den kan redigeres uten kode.
import type { LineRating } from "@psalmstar/protocol";
import ui from "../../../content/ui.nb.json";

export const uiText = {
  /** Ordet som vises etter en ferdig linje. */
  rating: ui.rangering satisfies Record<LineRating, string>,
  resultat: ui.resultat,
  venterTittel: ui.venter.tittel,
  venterTekst: ui.venter.tekst,
  /** «Kombo ×5». */
  kombo: (n: number): string => ui.kombo.replace("{n}", String(n)),
  /** Sangvalg og oppsett før runden. */
  start: ui.start,
  falskSanger: (prosent: number): string => ui.start.falskSanger.replace("{n}", String(prosent)),
  lobby: ui.lobby,
  /** Menyen: det som er likt på alle skjermene mellom lobbyen og sangen. */
  meny: ui.meny,
  sangvalg: ui.sangvalg,
  potpurri: ui.potpurri,
  fullskjerm: ui.fullskjerm,
  avbrutt: ui.avbrutt,
  feil: ui.feil,
  lydsjekk: ui.lydsjekk,
  bildet: ui.bildet,
  resultatknapper: ui.resultatknapper,
  spillemaate: ui.spillemaate,
  lag: ui.lag as [string, string],
  stafett: ui.stafett,
  rosevindu: ui.rosevindu,
  kvelden: ui.kvelden,
  solo: ui.solo,
  turnering: ui.turnering,
  quiz: ui.quiz,
  priser: ui.priser,
  sangerNavn: (n: number): string => ui.lobby.sangerNavn.replace("{n}", String(n)),
  mikrofonNavn: (n: number): string => ui.start.mikrofonNavn.replace("{n}", String(n)),
};
