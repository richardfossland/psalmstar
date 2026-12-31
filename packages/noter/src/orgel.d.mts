import type { OrganNote } from "./overgang.mjs";
export function renderOrgan(
  notes: readonly OrganNote[],
  opts: { seconds: number; melody?: string; bass?: string; wet?: number; rate?: number },
): { left: Float32Array; right: Float32Array; rate: number };
