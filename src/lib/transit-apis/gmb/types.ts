import type { GmbRegion } from "@/lib/types";

/**
 * Raw green-minibus shapes.
 * A public route code is unique only inside a region. Prefer `route_id`,
 * and always keep `region` beside `route_code`. No request is made in Phase 1.
 */

export interface GmbFeedEnvelope<T> {
  type?: string;
  version?: string;
  generated_timestamp?: string;
  data: T;
}

export interface GmbStopRaw {
  stop_seq: number;
  stop_id: number;
  name_en: string;
  name_tc: string;
  name_sc: string;
}

export interface GmbHeadwayRaw {
  weekdays: boolean[];
  public_holiday: boolean;
  headway_seq: number;
  start_time: string;
  end_time: string;
  frequency: number;
  frequency_upper: number | null;
}

export interface GmbDirectionRaw {
  route_seq: number;
  orig_en: string;
  orig_tc: string;
  orig_sc: string;
  dest_en: string;
  dest_tc: string;
  dest_sc: string;
  remarks_en: string | null;
  remarks_tc: string | null;
  remarks_sc: string | null;
  headways?: GmbHeadwayRaw[];
  stops: GmbStopRaw[];
}

export interface GmbRouteRaw {
  route_id: number;
  region: GmbRegion;
  route_code: string;
  description_en: string;
  description_tc: string;
  description_sc: string;
  directions: GmbDirectionRaw[];
}

export interface GmbStopDetailRaw {
  stop_id: number;
  name_en: string;
  name_tc: string;
  name_sc: string;
  lat: number;
  long: number;
}

export interface GmbEtaRaw {
  eta_seq: number;
  /** Minutes until arrival. Absent rows are an empty `eta` array, not a guessed headway. */
  diff: number;
  timestamp: string;
  remarks_en: string | null;
  remarks_tc: string | null;
  remarks_sc: string | null;
}

export interface GmbRouteStopEtaRaw {
  route_id: number;
  route_seq: number;
  stop_seq: number;
  eta: GmbEtaRaw[];
}

export type GmbRouteCodesResponse = GmbFeedEnvelope<string[]>;
export type GmbRouteResponse = GmbFeedEnvelope<GmbRouteRaw[]>;
export type GmbStopDetailResponse = GmbFeedEnvelope<GmbStopDetailRaw>;
export type GmbRouteStopEtaResponse = GmbFeedEnvelope<GmbRouteStopEtaRaw>;
