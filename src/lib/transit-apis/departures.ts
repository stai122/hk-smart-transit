import type { RealtimeDeparture } from "@/lib/types";
import { kmbBoundToDirection } from "@/lib/types";
import type { LocalizedText, MtrLineCode, MtrServiceStatus } from "@/lib/types";

import type { CtbEtaRaw } from "./ctb/types";
import type { GmbEtaRaw } from "./gmb/types";
import type { KmbEtaRaw } from "./kmb/types";
import type { MtrScheduleResponse, MtrTrainRaw } from "./mtr/types";

const MAX_MTR_TRAINS = 4;

export function minutesUntil(iso: string | null, now: Date): number | null {
  if (!iso) {
    return null;
  }
  const time = Date.parse(iso);
  if (Number.isNaN(time)) {
    return null;
  }
  return (time - now.getTime()) / 60_000;
}

function text(en: string, tc: string, sc?: string | null): LocalizedText {
  return { en: en.trim(), tc: tc.trim(), sc: (sc ?? tc).trim() };
}

function remarks(
  en: string | null | undefined,
  tc: string | null | undefined,
  sc: string | null | undefined,
): LocalizedText | null {
  const value = text(en ?? "", tc ?? "", sc ?? "");
  if (!value.en && !value.tc && !value.sc) {
    return null;
  }
  return value;
}

export function kmbDepartures(
  rows: readonly KmbEtaRaw[],
  stopId: string,
  now: Date,
  jointRoute: boolean,
): RealtimeDeparture[] {
  return rows.map((row) => {
    const operator = row.co === "LWB" ? "LWB" : "KMB";
    return {
      operator,
      route: {
        operator,
        route: row.route,
        direction: kmbBoundToDirection(row.dir),
        serviceType: row.service_type,
      },
      stopId,
      stopSeq: Number.isFinite(row.seq) ? row.seq : null,
      destination: text(row.dest_en, row.dest_tc, row.dest_sc),
      etaMin: minutesUntil(row.eta, now),
      etaAt: row.eta,
      seq: row.eta_seq,
      remarks: remarks(row.rmk_en, row.rmk_tc, row.rmk_sc),
      observedAt: row.data_timestamp,
      jointRoute,
      mtr: null,
    };
  });
}

export function ctbDepartures(
  rows: readonly CtbEtaRaw[],
  now: Date,
  jointRoute: boolean,
): RealtimeDeparture[] {
  return rows.map((row) => ({
    operator: "CTB",
    route: {
      operator: "CTB",
      route: row.route,
      direction: kmbBoundToDirection(row.dir),
    },
    stopId: row.stop,
    stopSeq: Number.isFinite(row.seq) ? row.seq : null,
    destination: text(row.dest_en, row.dest_tc, row.dest_sc),
    etaMin: minutesUntil(row.eta, now),
    etaAt: row.eta,
    seq: row.eta_seq,
    remarks: remarks(row.rmk_en, row.rmk_tc, row.rmk_sc),
    observedAt: row.data_timestamp,
    jointRoute,
    mtr: null,
  }));
}

export function gmbDepartures(input: {
  etas: readonly GmbEtaRaw[] | null;
  stopId: string;
  stopSeq: number;
  routeId: number;
  routeSeq: number;
  region: "HKI" | "KLN" | "NT";
  routeCode: string;
  now: Date;
  observedAt: string;
}): RealtimeDeparture[] {
  return (input.etas ?? []).map((row) => ({
    operator: "GMB" as const,
    route: {
      operator: "GMB" as const,
      region: input.region,
      routeId: input.routeId,
      routeCode: input.routeCode,
      routeSeq: input.routeSeq,
    },
    stopId: input.stopId,
    stopSeq: input.stopSeq,
    destination: text("", "", ""),
    etaMin: Number.isFinite(row.diff) ? row.diff : minutesUntil(row.timestamp, input.now),
    etaAt: row.timestamp,
    seq: row.eta_seq,
    remarks: remarks(row.remarks_en, row.remarks_tc, row.remarks_sc),
    observedAt: input.observedAt,
    jointRoute: false,
    mtr: null,
  }));
}

export interface MtrDepartureParse {
  departures: RealtimeDeparture[];
  serviceStatus: MtrServiceStatus;
  isDelay: boolean;
  message: string;
}

function trainDeparture(
  train: MtrTrainRaw,
  line: MtrLineCode,
  station: string,
  direction: "UP" | "DOWN",
  serviceStatus: MtrServiceStatus,
  isDelay: boolean,
  observedAt: string,
): RealtimeDeparture | null {
  const seq = Number(train.seq);
  if (!Number.isInteger(seq) || seq < 1 || seq > MAX_MTR_TRAINS) {
    return null;
  }
  const ttnt = Number(train.ttnt);
  return {
    operator: "MTR",
    route: { operator: "MTR", line, direction },
    stopId: station,
    stopSeq: null,
    destination: text(train.dest, train.dest, train.dest),
    etaMin: Number.isFinite(ttnt) ? ttnt : null,
    etaAt: train.time || null,
    seq,
    remarks: null,
    observedAt,
    jointRoute: false,
    mtr: {
      isDelay,
      serviceStatus,
      plat: train.plat,
      dest: train.dest,
      ttnt: Number.isFinite(ttnt) ? ttnt : 0,
      valid: train.valid === "Y",
      time: train.time,
    },
  };
}

/** Parse a next-train payload. At most four trains per direction are kept. */
export function mtrDepartures(
  payload: MtrScheduleResponse,
  line: MtrLineCode,
  station: string,
): MtrDepartureParse {
  const serviceStatus: MtrServiceStatus = payload.status === 0 ? 0 : 1;
  const isDelay = payload.isdelay === "Y";
  const message = payload.message ?? "";
  if (serviceStatus === 0 || !payload.data) {
    return { departures: [], serviceStatus, isDelay, message };
  }
  const board = payload.data[`${line}-${station}`];
  if (!board) {
    return { departures: [], serviceStatus, isDelay, message };
  }
  const observedAt = board.sys_time || payload.sys_time;
  const departures: RealtimeDeparture[] = [];
  for (const direction of ["UP", "DOWN"] as const) {
    const trains = board[direction] ?? [];
    for (const train of trains.slice(0, MAX_MTR_TRAINS)) {
      const departure = trainDeparture(
        train,
        line,
        station,
        direction,
        serviceStatus,
        isDelay,
        observedAt,
      );
      if (departure) {
        departures.push(departure);
      }
    }
  }
  return { departures, serviceStatus, isDelay, message };
}
