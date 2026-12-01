/**
 * Raw Citybus (CTB) shapes. NWFB has been absorbed into Citybus; new rows use `co: "CTB"`.
 * No request is made in Phase 1.
 */

export interface CtbFeedEnvelope<T> {
  type: string;
  version: string;
  generated_timestamp: string;
  data: T;
}

export interface CtbRouteRaw {
  co: "CTB";
  route: string;
  orig_en: string;
  orig_tc: string;
  orig_sc: string;
  dest_en: string;
  dest_tc: string;
  dest_sc: string;
}

/** Path direction on the Citybus route-stop feed. ETA rows use `I` / `O` instead. */
export type CtbDirectionPath = "inbound" | "outbound";

export interface CtbStopRaw {
  stop: string;
  name_en: string;
  name_tc: string;
  name_sc: string;
  lat: string;
  long: string;
}

export interface CtbRouteStopRaw {
  co: "CTB";
  route: string;
  dir: "I" | "O";
  seq: number;
  stop: string;
}

export interface CtbEtaRaw {
  co: "CTB";
  route: string;
  dir: "I" | "O";
  seq: number;
  stop: string;
  dest_tc: string;
  dest_sc: string;
  dest_en: string;
  eta_seq: number;
  /** ISO timestamp, or null when this row has no realtime ETA. */
  eta: string | null;
  rmk_tc: string;
  rmk_sc: string;
  rmk_en: string;
  data_timestamp: string;
}

export type CtbRouteListResponse = CtbFeedEnvelope<CtbRouteRaw[]>;
export type CtbRouteResponse = CtbFeedEnvelope<CtbRouteRaw>;
export type CtbStopResponse = CtbFeedEnvelope<CtbStopRaw>;
export type CtbRouteStopResponse = CtbFeedEnvelope<CtbRouteStopRaw[]>;
export type CtbEtaResponse = CtbFeedEnvelope<CtbEtaRaw[]>;
