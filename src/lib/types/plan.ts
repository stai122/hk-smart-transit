import type { HongKongTimezone } from "./constants";
import type { GeoPoint } from "./geo";
import type { CatchableJourneyResult } from "./journey";
import type { LocalizedText } from "./operators";
import type { OperatorError } from "./departure";

/** Stop geometry for one boarded leg, so the map can draw the ride. */
export interface PlanLegGeometry {
  boardStopId: string;
  alightStopId: string;
  boardName: LocalizedText;
  alightName: LocalizedText;
  board: GeoPoint;
  alight: GeoPoint;
  /** Stop coordinates from the boarding stop through the alighting stop. */
  path: GeoPoint[];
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
  /** True when the committed sample index is in use. */
  sample?: boolean;
  /**
   * Straight-line walk for the whole trip, buffers included, with no ride.
   * It is not a ranked journey.
   */
  walkOnlyMin: number;
  journeys: PlannedJourney[];
  omitted: PlanOmitted;
  errors: OperatorError[];
}
