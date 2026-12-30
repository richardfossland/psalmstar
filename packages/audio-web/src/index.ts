// Avspilling, sangklokke, mikrofon og tonehøyde i nettleseren (strøm F, bølge 2).
// Brukes av både verten (`SongClock` + `SongPlayer`) og mobilen (`OffsetClock`, ingen avspilling).
export { AudioContextSource, OffsetClock, SongClock, TimeMapper } from "./clock";
export type { ClockSample, ClockSource, SongClockOptions } from "./clock";
export { playGuide } from "./guide-voice";
export { openMic, micConstraints } from "./mic";
export type { Mic } from "./mic";
export { PitchNode, compilePitchWasm, fetchPitchWasm } from "./pitch-node";
export type { PitchNodeUrls } from "./pitch-node";
export { AudioLoadError, SongPlayer, decodeAudio, fetchAudio, loadAudio } from "./player";
export { stampFrame } from "./stamp";
export type { RawPitch, RenderToSong } from "./stamp";
