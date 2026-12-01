import type { TransitCatalog } from "@/lib/data/catalog";
import { ctbClient, type CtbClient } from "@/lib/transit-apis/ctb";
import type { CtbEtaRaw } from "@/lib/transit-apis/ctb/types";
import { gmbClient, type GmbClient } from "@/lib/transit-apis/gmb";
import type { GmbEtaRaw } from "@/lib/transit-apis/gmb/types";
import { kmbLwbClient, type KmbLwbClient } from "@/lib/transit-apis/kmb";
import type { KmbEtaRaw } from "@/lib/transit-apis/kmb/types";
import { mtrClient, type MtrClient } from "@/lib/transit-apis/mtr";
import type { MtrScheduleResponse } from "@/lib/transit-apis/mtr/types";

/**
 * Sample departures for the committed Central–Admiralty index.
 * Minutes are relative to `now`, so a plan stays catchable without a live feed.
 * Citybus 12 boards at Exchange Square. Four minutes is inside the hurry
 * window for the walk from the sample origin. KMB 101 is later, and catchable.
 */
export function createDemoClients(now: Date): {
  kmb: KmbLwbClient;
  ctb: CtbClient;
  mtr: MtrClient;
  gmb: GmbClient;
} {
  const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000).toISOString();
  const kmbRow = (route: string, minutes: number): KmbEtaRaw => ({
    co: "KMB",
    route,
    dir: "O",
    service_type: 1,
    seq: 2,
    dest_tc: "觀塘(裕民坊)",
    dest_sc: "观塘(裕民坊)",
    dest_en: "Kwun Tong (Yue Man Square)",
    eta_seq: 1,
    eta: at(minutes),
    rmk_tc: "",
    rmk_sc: "",
    rmk_en: "",
    data_timestamp: at(0),
  });
  const ctbRow = (stopId: string): CtbEtaRaw => ({
    co: "CTB",
    route: "12",
    dir: "O",
    seq: 4,
    stop: stopId,
    dest_tc: "羅便臣道/柏道(循環線)",
    dest_sc: "罗便臣道/柏道(循环线)",
    dest_en: "Robinson Road/ Park Road (Circular)",
    eta_seq: 1,
    eta: at(4),
    rmk_tc: "",
    rmk_sc: "",
    rmk_en: "",
    data_timestamp: at(0),
  });
  const gmbEta = (): GmbEtaRaw => ({
    eta_seq: 1,
    diff: 12,
    timestamp: at(12),
    remarks_en: null,
    remarks_tc: null,
    remarks_sc: null,
  });
  const unused = () => Promise.reject(new Error("unused"));
  const kmb: KmbLwbClient = {
    listRoutes: unused,
    getStop: unused,
    listRouteStops: unused,
    getStopEta: (stopId) =>
      Promise.resolve({
        type: "ETA",
        version: "1.0",
        generated_timestamp: at(0),
        data: stopId === "8002" ? [kmbRow("101", 16)] : [],
      }),
    getRouteEta: (stopId, route) =>
      Promise.resolve({
        type: "ETA",
        version: "1.0",
        generated_timestamp: at(0),
        data: stopId === "8002" && route === "101" ? [kmbRow("101", 16)] : [],
      }),
  };
  const ctb: CtbClient = {
    listRoutes: unused,
    getRoute: unused,
    getStop: unused,
    listRouteStops: unused,
    getRouteStopEta: (stopId, route) =>
      Promise.resolve({
        type: "ETA",
        version: "2.0",
        generated_timestamp: at(0),
        data: stopId === "1441" && route === "12" ? [ctbRow(stopId)] : [],
      }),
  };
  const gmb: GmbClient = {
    listRouteCodes: unused,
    getRoute: unused,
    listRouteStops: unused,
    getStop: unused,
    getStopEta: (stopId) => {
      const stopSeq = stopId === 2001 ? 1 : stopId === 2002 ? 2 : stopId === 2003 ? 3 : null;
      return Promise.resolve({
        generated_timestamp: at(0),
        data:
          stopSeq === null
            ? []
            : [{ route_id: 9001, route_seq: 1, stop_seq: stopSeq, eta: [gmbEta()] }],
      });
    },
    getRouteStopEta: (routeId) =>
      Promise.resolve({
        generated_timestamp: at(0),
        data: { eta: routeId === 9001 ? [gmbEta()] : [] },
      }),
  };
  const mtr: MtrClient = {
    getSchedule: (query) => {
      const payload: MtrScheduleResponse = {
        status: 1,
        message: "successful",
        sys_time: "2026-12-01 20:00:00",
        curr_time: "2026-12-01 20:00:00",
        isdelay: "Y",
        data: {
          [`${query.line}-${query.sta}`]: {
            curr_time: "2026-12-01 20:00:00",
            sys_time: "2026-12-01 20:00:00",
            UP:
              query.sta === "CEN"
                ? [{ seq: "1", dest: "ADM", plat: "1", time: "20:20:00", ttnt: "20", valid: "Y" }]
                : [],
            DOWN: [],
          },
        },
      };
      return Promise.resolve(payload);
    },
  };
  return { kmb, ctb, mtr, gmb };
}

export function operatorsFor(catalog: TransitCatalog | null, now: Date) {
  if (catalog?.index.source === "demo") {
    return createDemoClients(now);
  }
  return { kmb: kmbLwbClient, ctb: ctbClient, mtr: mtrClient, gmb: gmbClient };
}
