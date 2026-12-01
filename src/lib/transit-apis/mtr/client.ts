import type { MtrScheduleQuery, MtrScheduleResponse } from "./types";

/**
 * MTR heavy-rail next-train read API.
 * Phase 2 implements this. Phase 1 is the interface only.
 */
export interface MtrClient {
  getSchedule(query: MtrScheduleQuery): Promise<MtrScheduleResponse>;
}
