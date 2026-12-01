import type { CatchableJourneyResult, JourneyPlanRequest } from "@/lib/types";

import { planCatchableJourneys, type PlanDeps } from "./plan";

export type { CatchableJourneyResult, JourneyPlanRequest } from "@/lib/types";
export type { PlanDeps, PlanEngineResult } from "./plan";
export { gmbFeedIndicatesFull, planCatchableJourneys } from "./plan";
export { searchCandidates } from "./candidates";
export type { JourneyCandidate, MtrCandidate, SurfaceCandidate } from "./candidates";

export { assembleCatchableJourney, assessCatchability } from "@/lib/types";

/**
 * Fastest-arrival planner.
 *
 * Searches direct bus, green-minibus, and MTR rides, plus one MTR
 * interchange. A trip is dropped when the passenger cannot walk to the
 * boarding point before the realtime ETA. A missing ETA is not replaced
 * with a timetable.
 */
export interface JourneyPlanner {
  plan(request: JourneyPlanRequest): Promise<readonly CatchableJourneyResult[]>;
}

export class FastestArrivalPlanner implements JourneyPlanner {
  constructor(private readonly deps: PlanDeps) {}

  async plan(request: JourneyPlanRequest): Promise<readonly CatchableJourneyResult[]> {
    const result = await planCatchableJourneys(request, this.deps);
    return result.journeys.map((item) => item.journey);
  }
}
