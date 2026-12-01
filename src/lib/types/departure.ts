import type { HongKongTimezone } from "./constants";
import type { GeoPoint } from "./geo";
import type { MtrLegInfo } from "./journey";
import type {
  LocalizedText,
  Operator,
  RouteIdentity,
} from "./operators";

/**
 * One realtime departure from a proxied operator feed.
 * Phase 3 turns these into CatchableJourneyResult legs.
 * `etaMin` stays null when the feed has no ETA. This layer does not
 * invent a timetable time.
 */
export interface RealtimeDeparture {
  operator: Operator;
  route: RouteIdentity;
  stopId: string;
  stopSeq: number | null;
  destination: LocalizedText;
  etaMin: number | null;
  /** Feed timestamp for the arrival, when one was published. */
  etaAt: string | null;
  seq: number;
  remarks: LocalizedText | null;
  observedAt: string;
  /** True when this route number is published by both a franchised bus feed and Citybus. */
  jointRoute: boolean;
  mtr: (MtrLegInfo & { valid: boolean; time: string }) | null;
}

export interface OperatorNotice {
  operator: Operator;
  message: string;
  serviceStatus?: 0 | 1;
}

export interface OperatorError {
  operator: Operator;
  message: string;
}

export interface EtaApiResponse {
  timezone: HongKongTimezone;
  generatedAt: string;
  departures: RealtimeDeparture[];
  jointRouteNumbers: string[];
  notices: OperatorNotice[];
  errors: OperatorError[];
}

export interface NearbyStop {
  operator: Operator;
  stopId: string;
  name: LocalizedText;
  location: GeoPoint;
  /** Straight-line metres from the query point. */
  distanceM: number;
  /**
   * Walk estimate from the Phase 1 haversine provider
   * (straight-line metres × 1.35 / 75, plus the entry or traffic-light buffer).
   */
  walkToStopMin: number;
  departures: RealtimeDeparture[];
}

export interface NearbyApiResponse {
  timezone: HongKongTimezone;
  generatedAt: string;
  origin: GeoPoint;
  radiusM: number;
  indexGeneratedAt: string | null;
  /** True when the committed sample departures are in use. */
  sample?: boolean;
  /** True when nearby ETAs were read from the live operator feeds. */
  live?: boolean;
  stops: NearbyStop[];
  errors: OperatorError[];
}
