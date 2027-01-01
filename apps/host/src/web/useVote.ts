// Avstemningen etter en party-runde. Den går mens resultatet står på skjermen, og tar aldri over knappene.
import type { PhoneScreen } from "@psalmstar/protocol";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import content from "../../../../content/party.nb.json";
import type { HostRoom } from "../room/hostRoom";
import { QUIZ_BONUS } from "./evening";
import type { Ballot } from "./party";

const t = content.stemme;
const listed = (names: readonly string[]) => new Intl.ListFormat("nb", { type: "conjunction" }).format(names);
/** Så lenge kan det stemmes. */
const VOTE_MS = 20_000;

/** `onWon` får id-ene til vinnerne. `begin` starter, og `end` teller opp med en gang. */
export function useVote(room: HostRoom, onWon: (ids: readonly string[]) => void) {
  const [text, setText] = useState<string>();
  const running = useRef<{ ballot: Ballot; was: ReadonlyMap<string, PhoneScreen>; timer: ReturnType<typeof setTimeout> } | null>(null);
  const won = useRef(onWon);
  won.current = onWon;

  const votes = (b: Ballot) => {
    const out = new Map<string, string>();
    for (const { player, screen } of room.roster.players)
      if (b.options.has(player.id) && screen.screen === "vote" && screen.chosen !== null) out.set(player.id, screen.chosen);
    return out;
  };

  const end = useCallback(() => {
    const r = running.current;
    if (!r) return;
    running.current = null;
    clearTimeout(r.timer);
    const given = votes(r.ballot);
    const { ids, names } = r.ballot.count(given);
    // Mobilene går tilbake til resultatet sitt.
    for (const { player, screen } of room.roster.players) if (screen.screen === "vote") room.roster.setScreen(player.id, r.was.get(player.id) ?? { screen: "lobby" });
    setText(names.length ? t.vant.replace("{navn}", () => listed(names)).replace("{n}", String(QUIZ_BONUS)) : t.ingen);
    if (ids.length) won.current(ids);
  }, [room]);

  const begin = (ballot: Ballot | null) => {
    if (!ballot?.options.size) return;
    const was = new Map(room.roster.players.map((p) => [p.player.id, p.screen]));
    for (const [id, options] of ballot.options) room.roster.setScreen(id, { screen: "vote", question: ballot.question(id), options: [...options], chosen: null });
    running.current = { ballot, was, timer: setTimeout(end, VOTE_MS) };
    progress();
  };

  const progress = () => {
    const r = running.current;
    if (!r) return;
    const n = votes(r.ballot).size;
    // De som er gått, ventes det ikke på.
    const of = room.roster.players.filter((p) => r.ballot.options.has(p.player.id) && (p.player.connected || (p.screen.screen === "vote" && p.screen.chosen !== null))).length;
    if (n >= of) return end();
    setText(t.stem.replace("{stil}", () => r.ballot.style).replace("{n}", String(n)).replace("{av}", String(of)));
  };
  useEffect(progress, [room.players.value]);
  useEffect(() => end, [end]);

  return { text, begin, end, clear: () => setText(undefined) };
}
