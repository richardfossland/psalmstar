// Er det flere her enn det er plass til, sier vi det.
import { uiText } from "../../uiText";

/** Linja under «Hvem synger?» når det er for mange navn til å vise. */
export function singersText(singing: number, here: number): string {
  const t = uiText.sangvalg;
  if (singing >= here) return t.alleSynger.replace("{n}", String(singing));
  return (here - singing === 1 ? t.avSyngerEn : t.avSynger).replace("{n}", String(singing)).replace("{av}", String(here));
}

/** Linja før trekningen i turneringen. `audience` er de det ikke er plass til. */
export function entrantsText(entrants: number, audience: number): string {
  const t = uiText.turnering;
  const text = audience === 0 ? t.erMed : audience === 1 ? t.publikumEn : t.publikum;
  return text.replace("{n}", String(entrants)).replace("{m}", String(audience));
}
