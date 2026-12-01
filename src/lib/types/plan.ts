import type { HongKongTimezone } from "./constants";
import type { GeoPoint } from "./geo";
import type { CatchableJourneyResult } from "./journey";
import type { LocalizedText } from "./operators";
import type { OperatorError } from "./departure";

/**
 * Where a stop sits on the indexed direction of one boarded leg.
 * `earlier` is before the boarding stop. `later` is after the alighting stop.
 */
export type PlanStopRole = "earlier" | "board" | "via" | "alight" | "later";

/** One stop the map can place and the passenger can open in Google Maps. */
export interface PlanRouteStop {
  stopId: string;
  seq: number;
  name: LocalizedText;
  location: GeoPoint;
  role: PlanStopRole;
}

/** Stop geometry for one boarded leg, so the map can draw the ride. */
export interface PlanLegGeometry {
  boardStopId: string;
  alightStopId: string;
  boardName: LocalizedText;
  alightName: LocalizedText;
  board: GeoPoint;
  alight: GeoPoint;
  /**
   * Placed stops along the whole indexed direction, in running order.
   * Stops with no coordinates are omitted rather than given an invented point.
   * The line joins these stops. These operator feeds publish the sequence,
   * not a separate road centreline.
   */
  path: GeoPoint[];
  stops: PlanRouteStop[];
}

/** A catchable journey plus the coordinates the map needs. */
export interface PlannedJourney {
  journey: CatchableJourneyResult;
  geometry: PlanLegGeometry[];
}

export interface PlanOmitted {
  /** Realtime ETAs that leave before the passenger can walk there. */
  miss: number;
  /** Candidates whose feed had no ETA. No timetable is substituted. */
  noRealtime: number;
}

export interface PlanApiResponse {
  timezone: HongKongTimezone;
  generatedAt: string;
  departAt: string;
  origin: GeoPoint;
  destination: GeoPoint;
  indexGeneratedAt: string;
  /** True when the committed sample departures are in use. */
  sample?: boolean;
  /** True when the journeys were ranked from live operator ETAs. */
  live?: boolean;
  /**
   * How much of the bus and green-minibus network could be searched.
   * `sample-corridor` is the committed Central–Admiralty stops.
   * `none` means this answer is heavy rail only.
   */
  surface?: "full" | "sample-corridor" | "none";
  /**
   * Straight-line walk for the whole trip, buffers included, with no ride.
   * It is not a ranked journey.
   */
  walkOnlyMin: number;
  journeys: PlannedJourney[];
  omitted: PlanOmitted;
  errors: OperatorError[];
}
