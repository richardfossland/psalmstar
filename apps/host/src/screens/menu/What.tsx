// «Hva vil dere gjøre?»: spillemåtene og lekene, og hvem som spiller mot hvem i party.
import { uiText } from "../../uiText";
import { MODES, type PlayMode } from "../songs/singers";
import { Card, Menu, type Bar } from "./Menu";

const t = uiText.meny;
type Game = "turnering" | "quiz";
const GAMES: readonly Game[] = ["turnering", "quiz"];
const ART: Record<PlayMode | Game, string> = {
  duel: "M5 20V10Q5 6 7.5 4Q10 6 10 10V20ZM14 20V10Q14 6 16.5 4Q19 6 19 10V20Z",
  passTheMic: "M4 8H18L14 4M20 16H6L10 20",
  singAlong: "M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3M12 3V21M3 12H21",
  teams: "M5 21V4H11L9 7.5L11 11H5M15 21V4H21L19 7.5L21 11H15",
  party: "M13 2L5 13.5H11L10 22L19 10H13Z",
  turnering: "M7 4H17V10A5 5 0 0 1 7 10ZM7 6H3Q3 11 7.5 11M17 6H21Q21 11 16.5 11M12 15V20M8 20H16",
  quiz: "M8.5 9A3.5 3.5 0 1 1 13.5 12Q12 13 12 15M12 19V19.1",
};
const Art = ({ id }: { id: PlayMode | Game }) => (
  <svg class="art" viewBox="0 0 24 24" aria-hidden="true">
    <path d={ART[id]} />
  </svg>
);

interface Props {
  bar: Bar;
  error: string | null;
  onMode: (m: PlayMode) => void;
  onGame: (g: Game) => void;
  /** Mangler når ingen har sunget ennå. */
  onFinale?: () => void;
  onBack: () => void;
}

export function What({ bar, error, onMode, onGame, onFinale, onBack }: Props) {
  return (
    <Menu {...bar} title={t.hva} error={error} onBack={onBack}>
      <div class="cards">
        {MODES.map((m) => (
          <Card key={m} art={<Art id={m} />} name={uiText.spillemaate[m].navn} text={uiText.spillemaate[m].kort} onPick={() => onMode(m)} />
        ))}
        {GAMES.map((g) => (
          <Card key={g} art={<Art id={g} />} name={t.leker[g].navn} text={t.leker[g].kort} onPick={() => onGame(g)} />
        ))}
      </div>
      {onFinale && (
        <div class="bottom">
          <button class="link" onClick={onFinale}>
            {uiText.sangvalg.avslutt}
          </button>
        </div>
      )}
    </Menu>
  );
}

export function PartyWho({ bar, error, onPick, onBack }: { bar: Bar; error: string | null; onPick: (teams: boolean) => void; onBack: () => void }) {
  const p = uiText.spillemaate.party;
  return (
    <Menu {...bar} title={p.hvem} error={error} onBack={onBack}>
      <div class="cards two">
        <Card art={<Art id="teams" />} name={p.lag} text={p.lagTekst} onPick={() => onPick(true)} />
        <Card art={<Art id="duel" />} name={p.alene} text={p.aleneTekst} onPick={() => onPick(false)} />
      </div>
    </Menu>
  );
}
