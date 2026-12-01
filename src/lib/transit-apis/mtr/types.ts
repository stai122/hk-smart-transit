import type { MtrLineCode } from "@/lib/types";

/**
 * Raw MTR next-train payload.
 * `status` 0 is a special service or exception. `isdelay` is "Y" or "N".
 * Each direction lists at most four trains. `dest` is a station code and
 * forks on EAL (LOW / LMC) and TKL (POA / LHP). No request is made in Phase 1.
 */

export interface MtrTrainRaw {
  seq: string;
  dest: string;
  plat: string;
  time: string;
  /** Minutes to the train, as a string. */
  ttnt: string;
  valid: "Y" | "N";
  source?: string;
}

export interface MtrStationScheduleRaw {
  curr_time: string;
  sys_time: string;
  UP?: MtrTrainRaw[];
  DOWN?: MtrTrainRaw[];
}

export interface MtrScheduleResponse {
  status: 0 | 1;
  message: string;
  sys_time: string;
  curr_time: string;
  isdelay?: "Y" | "N";
  /**
   * Keyed by `${line}-${station}`, for example `EAL-LOW`.
   * Absent when status is 0 and the feed returns only a message.
   */
  data?: Record<string, MtrStationScheduleRaw>;
}

export interface MtrScheduleQuery {
  line: MtrLineCode;
  /** MTR station code, for example `ADM` or `LOW`. */
  sta: string;
  lang?: "TC" | "EN";
}
