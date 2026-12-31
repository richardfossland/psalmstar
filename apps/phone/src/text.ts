// All tekst på mobilen ligger i content/guide.nb.json.
import guide from "../../../content/guide.nb.json";
import kunngjoringer from "../../../content/kunngjoringer.nb.json";

export const text = guide.mobil;
export const noticeLabel = kunngjoringer.merke;
export const notices = kunngjoringer.kunngjoringer;
export const windowName = guide.vinduer;
export const fill = (s: string, v: Record<string, string | number>): string =>
  s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));

export type Platform = "iphone" | "android" | "annet";
export function platform(ua: string = navigator.userAgent, touchPoints: number = navigator.maxTouchPoints): Platform {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return "iphone";
  return /Android/.test(ua) ? "android" : "annet";
}
