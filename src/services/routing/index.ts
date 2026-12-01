import type {
  CatchableJourneyResult,
  JourneyPlanRequest,
} from "@/lib/types";

export type { CatchableJourneyResult, JourneyPlanRequest } from "@/lib/types";

export {
  assembleCatchableJourney,
  assessCatchability,
} from "@/lib/types";

/**
 * Fastest-arrival planner.
 *
 * A later phase will search itineraries, drop any trip the passenger cannot
 * walk to in time, and rank the rest by destination ETA. It must call
 * {@link assembleCatchableJourney} (or the same rules) and must not fill a
 * missing realtime ETA from a timetable.
 *
 * Phase 1 exports the contract only. There is no search here.
 */
export interface JourneyPlanner {
  plan(
    request: JourneyPlanRequest,
  ): Promise<readonly CatchableJourneyResult[]>;
}
