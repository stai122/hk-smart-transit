import type { HongKongTimezone } from "./constants";
import type { GeoPoint } from "./geo";
import type {
  LocalizedText,
  MtrServiceStatus,
  Operator,
  RouteIdentity,
} from "./operators";

/**
 * Outcome of comparing a realtime ETA with the moment the passenger can be
 * at the stop or on the platform.
 *
 * - `catchable` — ETA is later than the arrival by more than the hurry window.
 * - `hurry` — the passenger can make it, with at most two minutes to spare.
 * - `miss` — the vehicle is due before the passenger can arrive.
 * - `no-realtime` — the feed did not provide an ETA. There is no timetable fallback.
 */
export type Catchability = "catchable" | "hurry" | "miss" | "no-realtime";

export type BoardingCatchability = Extract<Catchability, "catchable" | "hurry">;

export const JOURNEY_TAGS = [
  "hurry-to-catch",
  "gmb-possibly-full",
  "mtr-delay",
  "mtr-special-service",
] as const;

export type JourneyTag = (typeof JOURNEY_TAGS)[number];

/** MTR fields copied onto a leg. `ttnt` is the feed value; `dest` may fork on EAL and TKL. */
export interface MtrLegInfo {
  isDelay: boolean;
  serviceStatus: MtrServiceStatus;
  plat: string;
  dest: string;
  ttnt: number;
}

interface LegDraftBase {
  route: RouteIdentity;
  boardStopId: string;
  alightStopId: string;
  /**
   * Stop sequence along the boarded route. 1 is the origin terminus.
   * Green minibuses boarded after sequence 1 are tagged possibly full.
   */
  stopSeq: number | null;
  /**
   * The green-minibus feed text says this departure is full.
   * Mid-route boardings are tagged as well, even when this is unset.
   */
  possiblyFull?: boolean;
  /**
   * Minutes of walking that end at this boarding point.
   * First leg: access walk from the origin, buffers included.
   * Later legs: transfer walk after the previous vehicle arrives, buffers included.
   * This is a duration, not an absolute clock time, except on the first leg
   * where the two coincide because the clock starts at departure.
   */
  walkToStopMin: number;
  /**
   * Realtime minutes from the journey clock until this vehicle is due.
   * `null` when the operator feed has no realtime ETA.
   * Scheduled times and headway guesses must not be passed here.
   */
  etaMin: number | null;
  inVehicleMin: number;
  destinationLabel?: LocalizedText;
}

export interface SurfaceLegDraft extends LegDraftBase {
  operator: Exclude<Operator, "MTR">;
}

export interface MtrLegDraft extends LegDraftBase {
  operator: "MTR";
  mtr: MtrLegInfo;
}

export type CatchableLegDraft = SurfaceLegDraft | MtrLegDraft;

export interface CatchableJourneyLeg {
  operator: Operator;
  route: RouteIdentity;
  boardStopId: string;
  alightStopId: string;
  stopSeq: number | null;
  destinationLabel: LocalizedText | null;
  /** Absolute minutes from departure when the passenger reaches the stop. */
  arrivalAtStopMin: number;
  /** Access or transfer walk duration that was used to reach the stop. */
  walkToStopMin: number;
  /** Absolute realtime ETA of the boarded vehicle, minutes from departure. */
  catchableEtaMin: number;
  /** `catchableEtaMin - arrivalAtStopMin`. Never negative on a returned leg. */
  waitAtStopMin: number;
  inVehicleMin: number;
  catchability: BoardingCatchability;
  tags: readonly JourneyTag[];
  mtr: MtrLegInfo | null;
}

/**
 * One itinerary the passenger can still board, timed through to the destination.
 *
 * Wait math, with every value in minutes on the same clock:
 * `waitAtStopMin = catchableEtaMin - walkToStopMin` for the first boarding.
 * The access walk is already included in `catchableEtaMin`, so it is not added again.
 * `transferMin` sums later-leg walks and waits only.
 *
 * `totalJourneyMin = catchableEtaMin + inVehicleMin + transferMin + walkToDestinationMin`
 *
 * Results exist only for realtime ETAs the passenger can reach
 * (`etaMin >= arrival`). Missing ETAs do not fall back to a schedule, and
 * those candidates are dropped rather than returned with a synthetic time.
 */
export interface CatchableJourneyResult {
  id: string;
  /** 1-based rank supplied by the caller. This type does not search or sort a choice set. */
  rank: number;
  legs: readonly CatchableJourneyLeg[];
  walkToStopMin: number;
  catchableEtaMin: number;
  waitAtStopMin: number;
  inVehicleMin: number;
  transferMin: number;
  walkToDestinationMin: number;
  totalJourneyMin: number;
  /** ISO 8601 arrival with a +08:00 offset. */
  destinationEta: string;
  timezone: HongKongTimezone;
  catchability: BoardingCatchability;
  tags: readonly JourneyTag[];
}

/** Input to the future fastest-arrival planner. Phase 1 does not search routes. */
export interface JourneyPlanRequest {
  origin: GeoPoint;
  destination: GeoPoint;
  /** ISO 8601 instant the passenger can start walking. */
  departAt: string;
}

export interface AssembleCatchableJourneyInput {
  id: string;
  rank: number;
  legs: readonly CatchableLegDraft[];
  walkToDestinationMin: number;
  /** Journey clock. The destination ETA is formatted in Asia/Hong_Kong. */
  departAt: Date;
}
