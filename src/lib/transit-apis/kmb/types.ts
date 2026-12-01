/**
 * Raw KMB and LWB shapes from the etabus data feed.
 * LWB uses the same payload with `co: "LWB"`. No request is made in Phase 1.
 */

export interface KmbFeedEnvelope<T> {
  type: string;
  version: string;
  generated_timestamp: string;
  data: T;
}

export interface KmbRouteRaw {
  route: string;
  bound: "O" | "I";
  service_type: string;
  orig_en: string;
  orig_tc: string;
  orig_sc: string;
  dest_en: string;
  dest_tc: string;
  dest_sc: string;
}

export interface KmbStopRaw {
  stop: string;
  name_en: string;
  name_tc: string;
  name_sc: string;
  lat: string;
  long: string;
}

export interface KmbRouteStopRaw {
  route: string;
  bound: "O" | "I";
  service_type: string;
  seq: string;
  stop: string;
}

export interface KmbEtaRaw {
  co: "KMB" | "LWB";
  route: string;
  dir: "O" | "I";
  service_type: number;
  seq: number;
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

export type KmbRouteListResponse = KmbFeedEnvelope<KmbRouteRaw[]>;
export type KmbStopResponse = KmbFeedEnvelope<KmbStopRaw>;
export type KmbStopListResponse = KmbFeedEnvelope<KmbStopRaw[]>;
export type KmbRouteStopResponse = KmbFeedEnvelope<KmbRouteStopRaw[]>;
export type KmbEtaResponse = KmbFeedEnvelope<KmbEtaRaw[]>;
