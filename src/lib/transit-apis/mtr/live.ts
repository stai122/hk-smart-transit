import { MTR_SCHEDULE_URL } from "../endpoints";
import { fetchJson } from "../http";
import type { MtrClient } from "./client";
import type { MtrScheduleResponse } from "./types";

export const mtrClient: MtrClient = {
  getSchedule(query) {
    const params = new URLSearchParams({
      line: query.line,
      sta: query.sta,
      lang: query.lang ?? "TC",
    });
    return fetchJson<MtrScheduleResponse>(`${MTR_SCHEDULE_URL}?${params.toString()}`);
  },
};
