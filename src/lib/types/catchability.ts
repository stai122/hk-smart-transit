import { HK_TIMEZONE, HURRY_TO_CATCH_SLACK_MIN } from "./constants";
import type {
  AssembleCatchableJourneyInput,
  BoardingCatchability,
  Catchability,
  CatchableJourneyLeg,
  CatchableJourneyResult,
  CatchableLegDraft,
  JourneyTag,
} from "./journey";
import { JOURNEY_TAGS } from "./journey";
import { formatHongKongIso } from "./time";

function assertFiniteMinute(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite number of minutes >= 0`);
  }
}

/**
 * Compare a realtime ETA with the earliest moment the passenger can board.
 *
 * For the first leg, `earliestArrivalMin` is `walkToStopMin` (buffers included).
 * The filter is `etaMin >= earliestArrivalMin`. A hit inside the next two
 * minutes is "hurry to catch". `null`, `NaN`, and non-finite ETAs are
 * `no-realtime`: callers must not replace them with a scheduled time.
 */
export function assessCatchability(
  earliestArrivalMin: number,
  etaMin: number | null,
): Catchability {
  assertFiniteMinute("earliestArrivalMin", earliestArrivalMin);
  if (etaMin === null || !Number.isFinite(etaMin)) {
    return "no-realtime";
  }
  if (etaMin < earliestArrivalMin) {
    return "miss";
  }
  if (etaMin <= earliestArrivalMin + HURRY_TO_CATCH_SLACK_MIN) {
    return "hurry";
  }
  return "catchable";
}

function tagsForLeg(
  leg: CatchableLegDraft,
  catchability: BoardingCatchability,
): JourneyTag[] {
  const tags: JourneyTag[] = [];
  if (catchability === "hurry") {
    tags.push("hurry-to-catch");
  }
  if (
    leg.operator === "GMB" &&
    ((leg.stopSeq !== null && leg.stopSeq > 1) || leg.possiblyFull === true)
  ) {
    tags.push("gmb-possibly-full");
  }
  if (leg.operator === "MTR" && leg.mtr.isDelay) {
    tags.push("mtr-delay");
  }
  if (leg.operator === "MTR" && leg.mtr.serviceStatus === 0) {
    tags.push("mtr-special-service");
  }
  return tags;
}

function aggregateTags(legs: readonly CatchableJourneyLeg[]): JourneyTag[] {
  const present = new Set(legs.flatMap((leg) => leg.tags));
  return JOURNEY_TAGS.filter((tag) => present.has(tag));
}

/**
 * Time one already-chosen itinerary and drop it when any boarding is missed
 * or has no realtime ETA.
 *
 * This is the catchability filter and the journey total. It does not search
 * routes, rank a choice set, or call operator feeds.
 * Returns null when the journey must be omitted. Throws on malformed numbers.
 */
export function assembleCatchableJourney(
  input: AssembleCatchableJourneyInput,
): CatchableJourneyResult | null {
  if (input.id.trim() === "") {
    throw new RangeError("id must not be empty");
  }
  if (!Number.isInteger(input.rank) || input.rank < 1) {
    throw new RangeError("rank must be an integer >= 1");
  }
  assertFiniteMinute("walkToDestinationMin", input.walkToDestinationMin);
  if (Number.isNaN(input.departAt.getTime())) {
    throw new RangeError("departAt must be a valid Date");
  }
  if (input.legs.length === 0) {
    return null;
  }

  const legs: CatchableJourneyLeg[] = [];
  let previousAlightMin = 0;
  let transferMin = 0;

  for (const [index, leg] of input.legs.entries()) {
    if (leg.route.operator !== leg.operator) {
      throw new TypeError(
        `Leg ${index} route operator (${leg.route.operator}) does not match ${leg.operator}`,
      );
    }
    assertFiniteMinute("walkToStopMin", leg.walkToStopMin);
    assertFiniteMinute("inVehicleMin", leg.inVehicleMin);
    if (leg.etaMin === null) {
      return null;
    }

    const arrivalAtStopMin =
      index === 0 ? leg.walkToStopMin : previousAlightMin + leg.walkToStopMin;
    const catchability = assessCatchability(arrivalAtStopMin, leg.etaMin);
    if (catchability !== "catchable" && catchability !== "hurry") {
      return null;
    }

    const waitAtStopMin = leg.etaMin - arrivalAtStopMin;
    if (index > 0) {
      transferMin += leg.walkToStopMin + waitAtStopMin;
    }

    legs.push({
      operator: leg.operator,
      route: leg.route,
      boardStopId: leg.boardStopId,
      alightStopId: leg.alightStopId,
      stopSeq: leg.stopSeq,
      destinationLabel: leg.destinationLabel ?? null,
      arrivalAtStopMin,
      walkToStopMin: leg.walkToStopMin,
      catchableEtaMin: leg.etaMin,
      waitAtStopMin,
      inVehicleMin: leg.inVehicleMin,
      catchability,
      tags: tagsForLeg(leg, catchability),
      mtr: leg.operator === "MTR" ? leg.mtr : null,
    });
    previousAlightMin = leg.etaMin + leg.inVehicleMin;
  }

  const first = legs[0];
  if (!first) {
    return null;
  }
  const inVehicleMin = legs.reduce((sum, leg) => sum + leg.inVehicleMin, 0);
  const totalJourneyMin =
    first.catchableEtaMin +
    inVehicleMin +
    transferMin +
    input.walkToDestinationMin;
  const catchability: BoardingCatchability = legs.some(
    (leg) => leg.catchability === "hurry",
  )
    ? "hurry"
    : "catchable";

  return {
    id: input.id,
    rank: input.rank,
    legs,
    walkToStopMin: first.walkToStopMin,
    catchableEtaMin: first.catchableEtaMin,
    waitAtStopMin: first.waitAtStopMin,
    inVehicleMin,
    transferMin,
    walkToDestinationMin: input.walkToDestinationMin,
    totalJourneyMin,
    destinationEta: formatHongKongIso(
      new Date(input.departAt.getTime() + totalJourneyMin * 60_000),
    ),
    timezone: HK_TIMEZONE,
    catchability,
    tags: aggregateTags(legs),
  };
}
