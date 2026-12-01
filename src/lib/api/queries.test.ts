import assert from "node:assert/strict";
import { test } from "node:test";

import { buildCatalog } from "../data/catalog";
import { findJointRouteNumbers } from "../data/joint";
import { emptyTransitIndex } from "../data/types";
import type { CtbClient } from "../transit-apis/ctb";
import type { GmbClient } from "../transit-apis/gmb";
import type { KmbLwbClient } from "../transit-apis/kmb";
import type { KmbEtaRaw } from "../transit-apis/kmb/types";
import type { MtrClient } from "../transit-apis/mtr";
import type { MtrScheduleResponse } from "../transit-apis/mtr/types";
import { parseEtaQuery, queryEta, type EtaDeps } from "./eta-query";
import { parseNearbyQuery, queryNearby } from "./nearby-query";

const now = new Date("2026-12-01T12:00:00.000Z");

function catalog() {
  const index = emptyTransitIndex("2026-12-01T00:00:00.000Z");
  index.jointRouteNumbers = ["101"];
  index.kmb.stops = [
    { id: "K1", name: { en: "Origin", tc: "起", sc: "起" }, lat: 22.28, lng: 114.16 },
  ];
  index.kmb.variants = [
    {
      route: "101",
      bound: "O",
      serviceType: 1,
      origin: { en: "Origin", tc: "起", sc: "起" },
      destination: { en: "End", tc: "終", sc: "终" },
      stopIds: ["K1"],
    },
  ];
  index.ctb.stops = [
    { id: "C1", name: { en: "Origin", tc: "起", sc: "起" }, lat: 22.2802, lng: 114.1602 },
  ];
  index.ctb.variants = [
    {
      route: "101",
      direction: "outbound",
      origin: { en: "Origin", tc: "起", sc: "起" },
      destination: { en: "End", tc: "終", sc: "终" },
      stopIds: ["C1"],
    },
  ];
  index.gmb.stops = [
    { id: "88", name: { en: "Mid", tc: "中", sc: "中" }, lat: 22.281, lng: 114.161 },
  ];
  index.gmb.routes = [
    {
      region: "HKI",
      routeId: 10,
      routeCode: "1",
      description: { en: "Normal", tc: "正常", sc: "正常" },
      directions: [
        {
          routeSeq: 1,
          origin: { en: "A", tc: "甲", sc: "甲" },
          destination: { en: "B", tc: "乙", sc: "乙" },
          stops: [{ stopSeq: 2, stopId: "88" }],
        },
      ],
    },
    {
      region: "KLN",
      routeId: 11,
      routeCode: "1",
      description: { en: "Normal", tc: "正常", sc: "正常" },
      directions: [
        {
          routeSeq: 1,
          origin: { en: "C", tc: "丙", sc: "丙" },
          destination: { en: "D", tc: "丁", sc: "丁" },
          stops: [{ stopSeq: 1, stopId: "89" }],
        },
      ],
    },
  ];
  index.mtr.stations = [
    {
      code: "ADM",
      stationId: "2",
      name: { en: "Admiralty", tc: "金鐘", sc: "金钟" },
      lat: 22.279,
      lng: 114.165,
      lines: ["TWL"],
    },
  ];
  return buildCatalog(index);
}

function kmbRow(): KmbEtaRaw {
  return {
    co: "KMB",
    route: "101",
    dir: "O",
    service_type: 1,
    seq: 1,
    dest_tc: "終",
    dest_sc: "终",
    dest_en: "End",
    eta_seq: 1,
    eta: "2026-12-01T12:10:00.000Z",
    rmk_tc: "",
    rmk_sc: "",
    rmk_en: "",
    data_timestamp: "2026-12-01T12:00:00+08:00",
  };
}

function deps(overrides: Partial<EtaDeps> = {}): EtaDeps & {
  calls: { kmb: string[]; ctb: string[]; mtr: string[]; gmb: string[] };
} {
  const calls = { kmb: [] as string[], ctb: [] as string[], mtr: [] as string[], gmb: [] as string[] };
  const kmb: KmbLwbClient = {
    listRoutes: () => Promise.reject(new Error("unused")),
    getStop: () => Promise.reject(new Error("unused")),
    listRouteStops: () => Promise.reject(new Error("unused")),
    getStopEta: (stopId) => {
      calls.kmb.push(`stop:${stopId}`);
      return Promise.resolve({
        type: "ETA",
        version: "1.0",
        generated_timestamp: "2026-12-01T12:00:00+08:00",
        data: [kmbRow()],
      });
    },
    getRouteEta: (stopId, route, serviceType) => {
      calls.kmb.push(`route:${stopId}:${route}:${serviceType}`);
      return Promise.resolve({
        type: "ETA",
        version: "1.0",
        generated_timestamp: "2026-12-01T12:00:00+08:00",
        data: [kmbRow()],
      });
    },
  };
  const ctb: CtbClient = {
    listRoutes: () => Promise.reject(new Error("unused")),
    getRoute: () => Promise.reject(new Error("unused")),
    getStop: () => Promise.reject(new Error("unused")),
    listRouteStops: () => Promise.reject(new Error("unused")),
    getRouteStopEta: (stopId, route) => {
      calls.ctb.push(`${stopId}:${route}`);
      return Promise.resolve({
        type: "ETA",
        version: "2.0",
        generated_timestamp: "2026-12-01T12:00:00+08:00",
        data: [
          {
            co: "CTB",
            route,
            dir: "O",
            seq: 1,
            stop: stopId,
            dest_tc: "終",
            dest_sc: "终",
            dest_en: "End",
            eta_seq: 1,
            eta: "2026-12-01T12:08:00.000Z",
            rmk_tc: "",
            rmk_sc: "",
            rmk_en: "",
            data_timestamp: "2026-12-01T12:00:00+08:00",
          },
        ],
      });
    },
  };
  const mtr: MtrClient = {
    getSchedule: (query) => {
      calls.mtr.push(`${query.line}:${query.sta}`);
      const payload: MtrScheduleResponse = {
        status: 1,
        message: "successful",
        sys_time: "2026-12-01 20:00:00",
        curr_time: "2026-12-01 20:00:00",
        isdelay: "N",
        data: {
          [`${query.line}-${query.sta}`]: {
            curr_time: "2026-12-01 20:00:00",
            sys_time: "2026-12-01 20:00:00",
            UP: [
              { seq: "1", dest: "TSW", plat: "1", time: "20:03:00", ttnt: "3", valid: "Y" },
            ],
            DOWN: [],
          },
        },
      };
      return Promise.resolve(payload);
    },
  };
  const gmb: GmbClient = {
    listRouteCodes: () => Promise.reject(new Error("unused")),
    getRoute: () => Promise.reject(new Error("unused")),
    listRouteStops: () => Promise.reject(new Error("unused")),
    getStop: () => Promise.reject(new Error("unused")),
    getStopEta: (stopId) => {
      calls.gmb.push(`stop:${stopId}`);
      return Promise.resolve({
        generated_timestamp: "2026-12-01T12:00:00+08:00",
        data: [
          {
            route_id: 10,
            route_seq: 1,
            stop_seq: 2,
            eta: [
              {
                eta_seq: 1,
                diff: 4,
                timestamp: "2026-12-01T12:04:00+08:00",
                remarks_en: null,
                remarks_tc: null,
                remarks_sc: null,
              },
            ],
          },
        ],
      });
    },
    getRouteStopEta: () => Promise.reject(new Error("unused")),
  };
  return {
    now,
    catalog: catalog(),
    kmb,
    ctb,
    mtr,
    gmb,
    calls,
    ...overrides,
  };
}

test("a joint route queries KMB and Citybus together", async () => {
  const client = deps();
  const parsed = parseEtaQuery(new URLSearchParams("route=101&stopId=K1"));
  assert.ok("query" in parsed);
  const result = await queryEta(parsed.query, client);
  assert.equal(result.status, 200);
  assert.deepEqual(client.calls.kmb, ["route:K1:101:1"]);
  assert.deepEqual(client.calls.ctb, ["C1:101"]);
  assert.ok("departures" in result.body);
  if ("departures" in result.body) {
    assert.equal(result.body.timezone, "Asia/Hong_Kong");
    assert.deepEqual(result.body.jointRouteNumbers, ["101"]);
    assert.equal(result.body.departures.length, 2);
    assert.deepEqual(
      result.body.departures.map((departure) => departure.operator).sort(),
      ["CTB", "KMB"],
    );
    assert.equal(result.body.departures.every((departure) => departure.jointRoute), true);
  }
});

test("MTR status and train fields survive the proxy", async () => {
  const client = deps();
  const parsed = parseEtaQuery(new URLSearchParams("line=TWL&sta=adm&lang=EN"));
  assert.ok("query" in parsed);
  const result = await queryEta(parsed.query, client);
  assert.equal(result.status, 200);
  assert.ok("departures" in result.body);
  if ("departures" in result.body) {
    assert.equal(result.body.departures.length, 1);
    assert.equal(result.body.departures[0]?.mtr?.ttnt, 3);
    assert.equal(result.body.departures[0]?.mtr?.plat, "1");
    assert.equal(result.body.departures[0]?.mtr?.dest, "TSW");
    assert.equal(result.body.departures[0]?.mtr?.serviceStatus, 1);
  }
});

test("GMB stop ETA uses region plus route id from the index", async () => {
  const client = deps();
  const parsed = parseEtaQuery(new URLSearchParams("operator=GMB&stopId=88"));
  assert.ok("query" in parsed);
  const result = await queryEta(parsed.query, client);
  assert.equal(result.status, 200);
  assert.ok("departures" in result.body);
  if ("departures" in result.body) {
    const route = result.body.departures[0]?.route;
    assert.equal(route?.operator, "GMB");
    if (route?.operator === "GMB") {
      assert.equal(route.region, "HKI");
      assert.equal(route.routeId, 10);
      assert.equal(route.routeCode, "1");
    }
  }
});

test("nearby rejects a missing index and otherwise sorts stops", async () => {
  const missing = await queryNearby(
    { origin: { lat: 22.28, lng: 114.16 }, radiusM: 800, limit: 12, operators: null },
    deps({ catalog: null }),
  );
  assert.equal(missing.status, 503);

  const parsed = parseNearbyQuery(
    new URLSearchParams("lat=22.28&lng=114.16&radiusM=800&limit=10"),
  );
  assert.ok("query" in parsed);
  const client = deps();
  const result = await queryNearby(parsed.query, client);
  assert.equal(result.status, 200);
  assert.ok("stops" in result.body);
  if ("stops" in result.body) {
    const ids = result.body.stops.map((stop) => stop.stopId);
    assert.deepEqual(ids, ["K1", "C1", "88", "ADM"]);
    assert.ok(result.body.stops[0] && result.body.stops[0].distanceM <= result.body.stops[1]!.distanceM);
    const admiralty = result.body.stops.find((stop) => stop.stopId === "ADM");
    assert.ok(admiralty);
    assert.ok(admiralty.walkToStopMin >= admiralty.distanceM / 75);
    assert.equal(admiralty.departures[0]?.operator, "MTR");
    assert.equal(client.calls.kmb.includes("stop:K1"), true);
    assert.equal(client.calls.gmb.includes("stop:88"), true);
  }
});

test("shared route numbers are joint only when the termini match", () => {
  const index = emptyTransitIndex("2026-12-01T00:00:00.000Z");
  index.kmb.stops = [
    { id: "K-A", name: { en: "Kwun Tong", tc: "觀塘", sc: "观塘" }, lat: 22.312, lng: 114.225 },
    { id: "K-B", name: { en: "Kennedy", tc: "堅尼地", sc: "坚尼地" }, lat: 22.281, lng: 114.128 },
    { id: "K-C", name: { en: "Chuk Yuen", tc: "竹園", sc: "竹园" }, lat: 22.345, lng: 114.193 },
    { id: "K-D", name: { en: "Star Ferry", tc: "尖沙咀", sc: "尖沙咀" }, lat: 22.294, lng: 114.169 },
  ];
  index.ctb.stops = [
    { id: "C-B", name: { en: "Kennedy", tc: "堅尼地", sc: "坚尼地" }, lat: 22.2811, lng: 114.1281 },
    { id: "C-A", name: { en: "Kwun Tong", tc: "觀塘", sc: "观塘" }, lat: 22.3121, lng: 114.2251 },
    { id: "C-E", name: { en: "Central", tc: "中環", sc: "中环" }, lat: 22.288, lng: 114.15 },
    { id: "C-F", name: { en: "Happy Valley", tc: "跑馬地", sc: "跑马地" }, lat: 22.27, lng: 114.185 },
  ];
  index.kmb.variants = [
    {
      route: "101",
      bound: "O",
      serviceType: 1,
      origin: { en: "Kwun Tong", tc: "觀塘", sc: "观塘" },
      destination: { en: "Kennedy", tc: "堅尼地", sc: "坚尼地" },
      stopIds: ["K-A", "K-B"],
    },
    {
      route: "1",
      bound: "O",
      serviceType: 1,
      origin: { en: "Chuk Yuen", tc: "竹園", sc: "竹园" },
      destination: { en: "Star Ferry", tc: "尖沙咀", sc: "尖沙咀" },
      stopIds: ["K-C", "K-D"],
    },
  ];
  index.ctb.variants = [
    {
      route: "101",
      direction: "outbound",
      origin: { en: "Kennedy", tc: "堅尼地", sc: "坚尼地" },
      destination: { en: "Kwun Tong", tc: "觀塘", sc: "观塘" },
      stopIds: ["C-B", "C-A"],
    },
    {
      route: "1",
      direction: "outbound",
      origin: { en: "Central", tc: "中環", sc: "中环" },
      destination: { en: "Happy Valley", tc: "跑馬地", sc: "跑马地" },
      stopIds: ["C-E", "C-F"],
    },
  ];
  assert.deepEqual(findJointRouteNumbers(index), ["101"]);
});

test("query parsers reject incomplete input", () => {
  assert.equal("error" in parseEtaQuery(new URLSearchParams()), true);
  assert.equal("error" in parseEtaQuery(new URLSearchParams("line=TWL")), true);
  assert.equal("error" in parseNearbyQuery(new URLSearchParams("lat=22.2")), true);
});
