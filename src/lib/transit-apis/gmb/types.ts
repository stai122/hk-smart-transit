import type { GmbRegion } from "@/lib/types";

/**
 * Raw green-minibus shapes from https://data.etagmb.gov.hk/.
 * A public route code is unique only inside a region. Prefer `route_id`,
 * and always keep `region` beside `route_code`.
 */

export interface GmbFeedEnvelope<T> {
  type?: string;
  version?: string;
  generated_timestamp?: string;
  data: T;
}

export interface GmbRouteListData {
  routes: string[];
  data_timestamp?: string;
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

/** Direction metadata. Stop sequences come from the route-stop endpoint. */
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

export interface GmbRouteStopRaw {
  stop_seq: number;
  stop_id: number;
  name_en: string;
  name_tc: string;
  name_sc: string;
}

export interface GmbRouteStopsData {
  route_stops: GmbRouteStopRaw[];
}

export interface GmbStopDetailRaw {
  coordinates: {
    wgs84: { latitude: number; longitude: number };
    hk80?: { latitude: number; longitude: number };
  };
  enabled?: boolean;
  remarks_en: string | null;
  remarks_tc: string | null;
  remarks_sc: string | null;
}

export interface GmbEtaRaw {
  eta_seq: number;
  /** Minutes until arrival. An empty list means the feed has no ETA. */
  diff: number;
  timestamp: string;
  remarks_en: string | null;
  remarks_tc: string | null;
  remarks_sc: string | null;
}

export interface GmbStopEtaEntry {
  route_id: number;
  route_seq: number;
  stop_seq: number;
  enabled?: boolean;
  eta: GmbEtaRaw[] | null;
}

export interface GmbRouteStopEtaData {
  stop_id?: number;
  enabled?: boolean;
  eta: GmbEtaRaw[] | null;
}

export type GmbRouteCodesResponse = GmbFeedEnvelope<GmbRouteListData>;
export type GmbRouteResponse = GmbFeedEnvelope<GmbRouteRaw[]>;
export type GmbRouteStopsResponse = GmbFeedEnvelope<GmbRouteStopsData>;
export type GmbStopDetailResponse = GmbFeedEnvelope<GmbStopDetailRaw>;
export type GmbStopEtaResponse = GmbFeedEnvelope<GmbStopEtaEntry[]>;
export type GmbRouteStopEtaResponse = GmbFeedEnvelope<GmbRouteStopEtaData>;
