import assert from "node:assert/strict";
import { test } from "node:test";

import { parsePlanQuery, queryPlan } from "../../lib/api/plan-query";
import { createDemoClients } from "../../lib/data/demo-clients";
import { loadTransitCatalog } from "../../lib/data/load";
import { mtrNetworkCatalog, mtrNetworkSection } from "../../lib/data/mtr-network";
import type { KmbLwbClient } from "../../lib/transit-apis/kmb";
import type { CtbClient } from "../../lib/transit-apis/ctb";
import type { GmbClient } from "../../lib/transit-apis/gmb";
import type { MtrClient } from "../../lib/transit-apis/mtr";
import type { MtrScheduleResponse } from "../../lib/transit-apis/mtr/types";
import { mtrStationLabel } from "../../components/planner/mtr-names";
import { STREET_CIRCUITY } from "../../lib/maps";

const now = new Date("2026-12-01T12:00:00.000Z");

function board(sta: string, ttnt: string): MtrScheduleResponse {
  return {
    status: 1,
    message: "successful",
    sys_time: "2026-12-01 20:00:00",
    curr_time: "2026-12-01 20:00:00",
    isdelay: "N",
    data: {
      [`TWL-${sta}`]: {
        curr_time: "2026-12-01 20:00:00",
        sys_time: "2026-12-01 20:00:00",
        UP: [{ seq: "1", dest: "TSW", plat: "1", time: "20:08:00", ttnt, valid: "Y" }],
        DOWN: [],
      },
    },
  };
}

function clients(ttnt: string): {
  kmb: KmbLwbClient;
  ctb: CtbClient;
  gmb: GmbClient;
  mtr: MtrClient;
} {
  const unused = () => Promise.reject(new Error("unused"));
  return {
    kmb: {
      listRoutes: unused,
      getStop: unused,
      listRouteStops: unused,
      getStopEta: unused,
      getRouteEta: () =>
        Promise.resolve({ type: "ETA", version: "1.0", generated_timestamp: now.toISOString(), data: [] }),
    },
    ctb: {
      listRoutes: unused,
      getRoute: unused,
      getStop: unused,
      listRouteStops: unused,
      getRouteStopEta: () =>
        Promise.resolve({ type: "ETA", version: "2.0", generated_timestamp: now.toISOString(), data: [] }),
    },
    gmb: {
      listRouteCodes: unused,
      getRoute: unused,
      listRouteStops: unused,
      getStop: unused,
      getStopEta: unused,
      getRouteStopEta: () => Promise.resolve({ generated_timestamp: now.toISOString(), data: { eta: [] } }),
    },
    mtr: {
      getSchedule: (query) => Promise.resolve(board(query.sta, ttnt)),
    },
  };
}

test("the heavy-rail network connects public stations without a bus index", () => {
  assert.equal(STREET_CIRCUITY, 1.35);
  const section = mtrNetworkSection();
  assert.equal(section.stations.length, 97);
  assert.equal(section.stations.every((station) => station.lat !== null && station.lng !== null), true);
  const island = section.sequences.find((sequence) => sequence.line === "ISL" && sequence.direction === "UT");
  const tsuenWan = section.sequences.find((sequence) => sequence.line === "TWL" && sequence.direction === "UT");
  assert.ok(island && tsuenWan);
  assert.ok(island.stations.indexOf("CEN") < island.stations.indexOf("ADM"));
  assert.ok(tsuenWan.stations.indexOf("TST") < tsuenWan.stations.indexOf("MOK"));
  const codes = new Set(section.stations.map((station) => station.code));
  assert.equal(section.sequences.every((sequence) => sequence.stations.every((code) => codes.has(code))), true);
  assert.equal(mtrStationLabel("CHW"), "柴灣");
  assert.equal(mtrStationLabel("金鐘"), "金鐘");
});

test("Tsim Sha Tsui to Mong Kok ranks a live catchable train outside the sample corridor", async () => {
  process.env.TRANSIT_INDEX_PATH = "/tmp/hk-smart-transit-missing-index.json";
  const catalog = loadTransitCatalog();
  assert.equal(catalog?.index.source, "demo");
  const stations = new Map(mtrNetworkSection().stations.map((station) => [station.code, station]));
  const tst = stations.get("TST");
  const mok = stations.get("MOK");
  assert.ok(tst?.lat && tst.lng && mok?.lat && mok.lng);
  const parsed = parsePlanQuery(
    new URLSearchParams({
      originLat: String(tst.lat + 0.0004),
      originLng: String(tst.lng),
      destLat: String(mok.lat),
      destLng: String(mok.lng),
    }),
    now,
  );
  assert.ok("query" in parsed);
  const result = await queryPlan(parsed.query, {
    now,
    catalog,
    ...clients("8"),
    etaSource: "live",
    mtrNetwork: mtrNetworkCatalog(),
  });
  assert.equal(result.status, 200);
  assert.ok("journeys" in result.body);
  if (!("journeys" in result.body)) {
    return;
  }
  assert.equal(result.body.sample, false);
  assert.equal(result.body.live, true);
  assert.equal(result.body.surface, "none");
  assert.ok(result.body.journeys.length >= 1);
  const first = result.body.journeys[0]?.journey;
  assert.equal(first?.legs[0]?.operator, "MTR");
  assert.equal(first?.legs.every((leg) => leg.operator === "MTR"), true);
  assert.ok((first?.totalJourneyMin ?? 0) > 0);
  const totals = result.body.journeys.map((item) => item.journey.totalJourneyMin);
  assert.deepEqual(totals, totals.slice().sort((left, right) => left - right));

  const missed = await queryPlan(parsed.query, {
    now,
    catalog,
    ...clients("1"),
    etaSource: "live",
    mtrNetwork: mtrNetworkCatalog(),
  });
  assert.ok("journeys" in missed.body);
  if ("journeys" in missed.body) {
    assert.equal(missed.body.journeys.length, 0);
    assert.ok(missed.body.omitted.miss > 0);
    assert.equal(missed.body.sample, false);
  }
});

test("sample departures stay labeled when live rail is not requested", async () => {
  process.env.TRANSIT_INDEX_PATH = "/tmp/hk-smart-transit-missing-index.json";
  const catalog = loadTransitCatalog();
  const parsed = parsePlanQuery(
    new URLSearchParams({
      originLat: "22.2849",
      originLng: "114.1581",
      destLat: "22.2784",
      destLng: "114.1652",
    }),
    now,
  );
  assert.ok("query" in parsed);
  const result = await queryPlan(parsed.query, {
    now,
    catalog,
    ...createDemoClients(now),
    etaSource: "sample",
    mtrNetwork: null,
  });
  assert.ok("journeys" in result.body);
  if ("journeys" in result.body) {
    assert.equal(result.body.sample, true);
    assert.equal(result.body.live, false);
    assert.ok(result.body.journeys.length >= 1);
  }
});
