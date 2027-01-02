// Det som skal overleve at vertsfanen lukkes: rommet, kvelden og turneringen. Fanen har sin egen
// kopi i sessionStorage. En ny fane henter den i localStorage, så lenge den er under tre timer gammel.

export const KEEP_MS = 3 * 60 * 60 * 1000;
/** Når en vertsfane sist var i live. */
const SEEN = "psalmstar.sist";
const KEYS = ["psalmstar.rom", "psalmstar.kveld", "psalmstar.turnering"] as const;
type Key = (typeof KEYS)[number];

/** En fane som er overtatt av en annen, rører ikke det felles lageret. */
let owner = true;
export const setOwner = (mine: boolean): void => void (owner = mine);

function attempt<T>(f: () => T): T | null {
  try {
    return f();
  } catch {
    return null; // uten lagring varer det til siden lastes på nytt
  }
}

/** Sier at kvelden fortsatt er i gang. */
export function stillHere(): void {
  if (owner) attempt(() => localStorage.setItem(SEEN, String(Date.now())));
}

export function keep(key: Key, value: string | null): void {
  attempt(() => (value === null ? sessionStorage.removeItem(key) : sessionStorage.setItem(key, value)));
  if (!owner) return;
  attempt(() => (value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value)));
  stillHere();
}

export function kept(key: Key): string | null {
  // En gammel kveld slettes før noe nytt kan få den til å se fersk ut.
  attempt(() => {
    if (!(Date.now() - Number(localStorage.getItem(SEEN)) < KEEP_MS)) for (const k of KEYS) localStorage.removeItem(k);
  });
  return attempt(() => sessionStorage.getItem(key)) ?? attempt(() => localStorage.getItem(key));
}
