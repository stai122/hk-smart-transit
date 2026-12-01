import { MTR_SCHEDULE_URL } from "../endpoints";
import { fetchLiveJson } from "../live-gate";
import type { MtrClient } from "./client";
import type { MtrScheduleResponse } from "./types";

export const mtrClient: MtrClient = {
  getSchedule(query) {
    const params = new URLSearchParams({
      line: query.line,
      sta: query.sta,
      lang: query.lang ?? "TC",
    });
    return fetchLiveJson<MtrScheduleResponse>(`${MTR_SCHEDULE_URL}?${params.toString()}`);
  },
};
