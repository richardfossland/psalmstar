// Linjer som ruller forbi, som på en nyhetskanal. Storskjermen og mobilen deler den.

/** Trekker i tilfeldig rekkefølge. Ingenting kommer igjen før alt er vist, og aldri to like på rad. */
export function shuffleBag<T>(items: readonly T[], random: () => number = Math.random): () => T {
  let bag: T[] = [];
  let last: T | undefined;
  return () => {
    if (!bag.length) {
      bag = items.map((x) => [random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
      if (bag.length > 1 && bag.at(-1) === last) bag.unshift(bag.pop()!);
    }
    return (last = bag.pop()!);
  };
}

/** Fyller `track` med linjer og ruller dem mot venstre med jevn fart (`pxPerSec`). Returnerer en stoppfunksjon. */
export function rollTicker(track: HTMLElement, lines: readonly string[], pxPerSec: () => number): () => void {
  const next = shuffleBag(lines);
  let anim: Animation | null = null;
  let stopped = false;
  const add = () => {
    const el = document.createElement("span");
    el.textContent = next();
    track.append(el);
    return el.getBoundingClientRect().width;
  };
  const step = () => {
    const first = track.firstElementChild?.getBoundingClientRect().width || add();
    // Alltid nok linjer til å dekke hele bredden når den første er ute.
    while (track.childElementCount < 40 && track.scrollWidth < track.parentElement!.clientWidth + first) if (!add()) break;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Er linja skjult, har den ingen bredde. Da venter vi litt i stedet for å spinne.
    const ms = first > 0 ? (first / pxPerSec()) * 1000 : 1000;
    anim = track.animate([{ transform: "none" }, { transform: `translateX(${-first}px)` }], { duration: ms, fill: "forwards" });
    anim.onfinish = () => {
      if (stopped) return;
      track.firstElementChild?.remove();
      anim?.cancel();
      step();
    };
  };
  track.replaceChildren();
  step();
  return () => {
    stopped = true;
    anim?.cancel();
  };
}
