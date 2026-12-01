import assert from "node:assert/strict";
import { test } from "node:test";

import { parsePlanQuery, queryPlan } from "../../lib/api/plan-query";
import { buildCatalog } from "../../lib/data/catalog";
import { emptyTransitIndex, type TransitIndex } from "../../lib/data/types";
import { haversineMeters, STREET_CIRCUITY } from "../../lib/maps";
import { googleMapsWalkingUrl } from "../../lib/maps/navigate";
import { journeyMap } from "../../components/planner/selection";
import type { CtbClient } from "../../lib/transit-apis/ctb";
import type { CtbEtaRaw } from "../../lib/transit-apis/ctb/types";
import type { GmbClient } from "../../lib/transit-apis/gmb";
import type { GmbEtaRaw } from "../../lib/transit-apis/gmb/types";
import type { KmbLwbClient } from "../../lib/transit-apis/kmb";
import type { KmbEtaRaw } from "../../lib/transit-apis/kmb/types";
import type { MtrClient } from "../../lib/transit-apis/mtr";
import type { MtrScheduleResponse } from "../../lib/transit-apis/mtr/types";
import type { LocalizedText } from "../../lib/types";
import { readMapPoint } from "../../components/planner/points";
import { createDemoClients } from "../../lib/data/demo-clients";
import { loadTransitCatalog } from "../../lib/data/load";
import { INDEX_NOT_READY } from "../../lib/api/messages";
import { gmbFeedIndicatesFull, planCatchableJourneys, type PlanDeps } from "./plan";

const now = new Date("2026-12-01T12:00:00.000Z");
const origin = { lat: 22.28, lng: 114.16 };
const destination = { lat: 22.281, lng: 114.16 };

function text(en: string): LocalizedText {
  return { en, tc: en, sc: en };
}

function index(): TransitIndex {
  return emptyTransitIndex("2026-12-01T00:00:00.000Z");
}

function at(minutes: number): string {
  return new Date(now.getTime() + minutes * 60_000).toISOString();
}

function kmbRow(route: string, minutes: number | null, co: "KMB" | "LWB" = "KMB"): KmbEtaRaw {
  return {
    co,
    route,
    dir: "O",
    service_type: 1,
    seq: 1,
    dest_tc: "終",
    dest_sc: "终",
    dest_en: "End",
    eta_seq: 1,
    eta: minutes === null ? null : at(minutes),
    rmk_tc: "",
    rmk_sc: "",
    rmk_en: "",
    data_timestamp: "2026-12-01T20:00:00+08:00",
  };
}

function deps(
  catalogIndex: TransitIndex,
  script: {
    kmb?: (stopId: string, route: string, serviceType: number) => KmbEtaRaw[];
    ctb?: (stopId: string, route: string) => CtbEtaRaw[];
    gmb?: (routeId: number, routeSeq: number, stopSeq: number) => GmbEtaRaw[];
    mtr?: (line: string, sta: string) => MtrScheduleResponse;
  } = {},
): PlanDeps {
  const kmb: KmbLwbClient = {
    listRoutes: () => Promise.reject(new Error("unused")),
    getStop: () => Promise.reject(new Error("unused")),
    listRouteStops: () => Promise.reject(new Error("unused")),
    getStopEta: () => Promise.reject(new Error("unused")),
    getRouteEta: (stopId, route, serviceType) =>
      Promise.resolve({
        type: "ETA",
        version: "1.0",
        generated_timestamp: "2026-12-01T20:00:00+08:00",
        data: script.kmb?.(stopId, route, serviceType) ?? [],
      }),
  };
  const ctb: CtbClient = {
    listRoutes: () => Promise.reject(new Error("unused")),
    getRoute: () => Promise.reject(new Error("unused")),
    getStop: () => Promise.reject(new Error("unused")),
    listRouteStops: () => Promise.reject(new Error("unused")),
    getRouteStopEta: (stopId, route) =>
      Promise.resolve({
        type: "ETA",
        version: "2.0",
        generated_timestamp: "2026-12-01T20:00:00+08:00",
        data: script.ctb?.(stopId, route) ?? [],
      }),
  };
  const gmb: GmbClient = {
    listRouteCodes: () => Promise.reject(new Error("unused")),
    getRoute: () => Promise.reject(new Error("unused")),
    listRouteStops: () => Promise.reject(new Error("unused")),
    getStop: () => Promise.reject(new Error("unused")),
    getStopEta: () => Promise.reject(new Error("unused")),
    getRouteStopEta: (routeId, routeSeq, stopSeq) =>
      Promise.resolve({
        generated_timestamp: "2026-12-01T20:00:00+08:00",
        data: { eta: script.gmb?.(routeId, routeSeq, stopSeq) ?? [] },
      }),
  };
  const mtr: MtrClient = {
    getSchedule: (query) => {
      if (script.mtr) {
        return Promise.resolve(script.mtr(query.line, query.sta));
      }
      const empty: MtrScheduleResponse = {
        status: 1,
        message: "successful",
        sys_time: "2026-12-01 20:00:00",
        curr_time: "2026-12-01 20:00:00",
        isdelay: "N",
        data: {
          [`${query.line}-${query.sta}`]: {
            curr_time: "2026-12-01 20:00:00",
            sys_time: "2026-12-01 20:00:00",
            UP: [],
            DOWN: [],
          },
        },
      };
      return Promise.resolve(empty);
    },
  };
  return { now, catalog: buildCatalog(catalogIndex), kmb, ctb, mtr, gmb };
}

function request() {
  return {
    origin,
    destination,
    departAt: now.toISOString(),
  };
}

test("street circuity stays 1.35 in the walk used by the planner", () => {
  assert.equal(STREET_CIRCUITY, 1.35);
  const metres = haversineMeters(origin, destination);
  assert.ok(metres > 0);
});

test("a vehicle that leaves before the walk arrives is skipped", async () => {
  const data = index();
  data.kmb.stops = [
    { id: "O", name: text("Origin"), lat: origin.lat, lng: origin.lng },
    { id: "D", name: text("Dest"), lat: destination.lat, lng: destination.lng },
  ];
  data.kmb.variants = [
    {
      route: "NOW",
      bound: "O",
      serviceType: 1,
      origin: text("Origin"),
      destination: text("Dest"),
      stopIds: ["O", "D"],
    },
    {
      route: "LATER",
      bound: "O",
      serviceType: 1,
      origin: text("Origin"),
      destination: text("Dest"),
      stopIds: ["O", "D"],
    },
  ];
  const result = await planCatchableJourneys(
    request(),
    deps(data, {
      kmb: (_stop, route) => [kmbRow(route, route === "NOW" ? 0 : 12)],
    }),
  );
  assert.equal(result.journeys.length, 1);
  assert.equal(result.journeys[0]?.journey.legs[0]?.route.operator, "KMB");
  const route = result.journeys[0]?.journey.legs[0]?.route;
  assert.equal(route?.operator === "KMB" && route.route, "LATER");
  assert.equal(result.omitted.miss, 1);
  assert.equal(result.journeys[0]?.journey.rank, 1);
  assert.ok(result.journeys[0] && result.journeys[0].geometry[0]?.path.length >= 2);
});

test("the next bus is kept when an earlier one on the same route is a miss", async () => {
  const data = index();
  data.kmb.stops = [
    { id: "O", name: text("Origin"), lat: origin.lat, lng: origin.lng },
    { id: "D", name: text("Dest"), lat: destination.lat, lng: destination.lng },
  ];
  data.kmb.variants = [
    {
      route: "1",
      bound: "O",
      serviceType: 1,
      origin: text("Origin"),
      destination: text("Dest"),
      stopIds: ["O", "D"],
    },
  ];
  const result = await planCatchableJourneys(
    request(),
    deps(data, {
      kmb: () => [
        { ...kmbRow("1", 0), eta_seq: 1 },
        { ...kmbRow("1", 12), eta_seq: 2 },
      ],
    }),
  );
  assert.equal(result.journeys.length, 1);
  assert.ok(Math.abs((result.journeys[0]?.journey.catchableEtaMin ?? 0) - 12) < 0.01);
  assert.equal(result.omitted.miss, 0);
});

test("a missing ETA is not replaced with a timetable", async () => {
  const data = index();
  data.kmb.stops = [
    { id: "O", name: text("Origin"), lat: origin.lat, lng: origin.lng },
    { id: "D", name: text("Dest"), lat: destination.lat, lng: destination.lng },
  ];
  data.kmb.variants = [
    {
      route: "1",
      bound: "O",
      serviceType: 1,
      origin: text("Origin"),
      destination: text("Dest"),
      stopIds: ["O", "D"],
    },
  ];
  const result = await planCatchableJourneys(
    request(),
    deps(data, { kmb: () => [kmbRow("1", null)] }),
  );
  assert.equal(result.journeys.length, 0);
  assert.equal(result.omitted.noRealtime, 1);
});

test("the faster arrival ranks first, and a tight walk is tagged hurry", async () => {
  const data = index();
  data.kmb.stops = [
    { id: "O", name: text("Origin"), lat: origin.lat, lng: origin.lng },
    { id: "D", name: text("Dest"), lat: destination.lat, lng: destination.lng },
    { id: "Z", name: text("Detour"), lat: 22.32, lng: 114.16 },
  ];
  data.kmb.variants = [
    {
      route: "FAST",
      bound: "O",
      serviceType: 1,
      origin: text("Origin"),
      destination: text("Dest"),
      stopIds: ["O", "D"],
    },
    {
      route: "SLOW",
      bound: "O",
      serviceType: 1,
      origin: text("Origin"),
      destination: text("Dest"),
      stopIds: ["O", "Z", "D"],
    },
  ];
  const result = await planCatchableJourneys(
    request(),
    deps(data, {
      kmb: (_stop, route) => [kmbRow(route, route === "FAST" ? 3 : 4)],
    }),
  );
  assert.equal(result.journeys.length, 2);
  const first = result.journeys[0]?.journey.legs[0]?.route;
  const second = result.journeys[1]?.journey;
  assert.equal(first?.operator === "KMB" && first.route, "FAST");
  assert.equal(result.journeys[0]?.journey.catchability, "hurry");
  assert.equal(result.journeys[0]?.journey.tags.includes("hurry-to-catch"), true);
  assert.equal(result.journeys[0]?.journey.rank, 1);
  assert.equal(second?.rank, 2);
  assert.ok(
    result.journeys[0] &&
      result.journeys[1] &&
      result.journeys[0].journey.totalJourneyMin < result.journeys[1].journey.totalJourneyMin,
  );
});

test("a route that only runs the other way is not a journey", async () => {
  const farDest = { lat: 22.3, lng: 114.16 };
  const data = index();
  data.kmb.stops = [
    { id: "O", name: text("Origin"), lat: origin.lat, lng: origin.lng },
    { id: "D", name: text("Dest"), lat: farDest.lat, lng: farDest.lng },
  ];
  data.kmb.variants = [
    {
      route: "1",
      bound: "O",
      serviceType: 1,
      origin: text("Dest"),
      destination: text("Origin"),
      stopIds: ["D", "O"],
    },
  ];
  const result = await planCatchableJourneys(
    { origin, destination: farDest, departAt: now.toISOString() },
    deps(data, { kmb: () => [kmbRow("1", 10)] }),
  );
  assert.equal(result.journeys.length, 0);
  assert.equal(result.omitted.miss, 0);
  assert.equal(result.omitted.noRealtime, 0);
});

test("LWB keeps its operator from the feed", async () => {
  const data = index();
  data.kmb.stops = [
    { id: "O", name: text("Origin"), lat: origin.lat, lng: origin.lng },
    { id: "D", name: text("Dest"), lat: destination.lat, lng: destination.lng },
  ];
  data.kmb.variants = [
    {
      route: "A33",
      bound: "O",
      serviceType: 1,
      origin: text("Origin"),
      destination: text("Dest"),
      stopIds: ["O", "D"],
    },
  ];
  const result = await planCatchableJourneys(
    request(),
    deps(data, { kmb: () => [kmbRow("A33", 10, "LWB")] }),
  );
  assert.equal(result.journeys[0]?.journey.legs[0]?.operator, "LWB");
});

test("green minibuses boarded mid-route or marked full carry the full-seat warning", async () => {
  assert.equal(gmbFeedIndicatesFull({ en: "fully air conditioned", tc: "", sc: "" }), false);
  assert.equal(gmbFeedIndicatesFull({ en: "", tc: "滿座", sc: "满座" }), true);

  const mid = index();
  mid.gmb.stops = [
    { id: "1", name: text("Terminus"), lat: 22.25, lng: 114.1 },
    { id: "2", name: text("Origin"), lat: origin.lat, lng: origin.lng },
    { id: "3", name: text("Dest"), lat: destination.lat, lng: destination.lng },
  ];
  mid.gmb.routes = [
    {
      region: "HKI",
      routeId: 10,
      routeCode: "4",
      description: text("Normal"),
      directions: [
        {
          routeSeq: 1,
          origin: text("Terminus"),
          destination: text("Dest"),
          stops: [
            { stopSeq: 1, stopId: "1" },
            { stopSeq: 2, stopId: "2" },
            { stopSeq: 3, stopId: "3" },
          ],
        },
      ],
    },
  ];
  const midResult = await planCatchableJourneys(
    request(),
    deps(mid, {
      gmb: () => [
        {
          eta_seq: 1,
          diff: 10,
          timestamp: at(10),
          remarks_en: null,
          remarks_tc: null,
          remarks_sc: null,
        },
      ],
    }),
  );
  assert.equal(midResult.journeys[0]?.journey.tags.includes("gmb-possibly-full"), true);
  assert.equal(midResult.journeys[0]?.journey.legs[0]?.stopSeq, 2);
  const gmbRoute = midResult.journeys[0]?.journey.legs[0]?.route;
  assert.equal(gmbRoute?.operator === "GMB" && gmbRoute.region, "HKI");

  const full = index();
  full.gmb.stops = [
    { id: "1", name: text("Origin"), lat: origin.lat, lng: origin.lng },
    { id: "2", name: text("Dest"), lat: destination.lat, lng: destination.lng },
  ];
  full.gmb.routes = [
    {
      region: "KLN",
      routeId: 11,
      routeCode: "1",
      description: text("Normal"),
      directions: [
        {
          routeSeq: 1,
          origin: text("Origin"),
          destination: text("Dest"),
          stops: [
            { stopSeq: 1, stopId: "1" },
            { stopSeq: 2, stopId: "2" },
          ],
        },
      ],
    },
  ];
  const fullResult = await planCatchableJourneys(
    request(),
    deps(full, {
      gmb: () => [
        {
          eta_seq: 1,
          diff: 10,
          timestamp: at(10),
          remarks_en: "Full",
          remarks_tc: "滿座",
          remarks_sc: "满座",
        },
      ],
    }),
  );
  assert.equal(fullResult.journeys[0]?.journey.legs[0]?.stopSeq, 1);
  assert.equal(fullResult.journeys[0]?.journey.tags.includes("gmb-possibly-full"), true);
});

test("MTR entry buffer skips a train that street time alone would catch, and delay is tagged", async () => {
  const data = index();
  data.mtr.stations = [
    { code: "A", stationId: "1", name: text("Origin"), lat: origin.lat, lng: origin.lng, lines: ["TWL"] },
    { code: "B", stationId: "2", name: text("Dest"), lat: destination.lat, lng: destination.lng, lines: ["TWL"] },
  ];
  data.mtr.sequences = [{ line: "TWL", direction: "UT", stations: ["A", "B"] }];
  const missed = await planCatchableJourneys(
    request(),
    deps(data, { mtr: () => board("TWL", "A", "3", "B", "N") }),
  );
  assert.equal(missed.journeys.length, 0);
  assert.equal(missed.omitted.miss, 1);

  const delayed = await planCatchableJourneys(
    request(),
    deps(data, { mtr: () => board("TWL", "A", "10", "B", "Y") }),
  );
  assert.equal(delayed.journeys.length, 1);
  assert.equal(delayed.journeys[0]?.journey.tags.includes("mtr-delay"), true);
  assert.equal(delayed.journeys[0]?.journey.legs[0]?.mtr?.isDelay, true);
  assert.ok((delayed.journeys[0]?.journey.walkToStopMin ?? 0) >= 4);
});

test("an MTR train that turns back before the alighting station is skipped", async () => {
  const data = index();
  data.mtr.stations = [
    { code: "A", stationId: "1", name: text("Origin"), lat: origin.lat, lng: origin.lng, lines: ["TWL"] },
    { code: "B", stationId: "2", name: text("Dest"), lat: destination.lat, lng: destination.lng, lines: ["TWL"] },
  ];
  data.mtr.sequences = [{ line: "TWL", direction: "UT", stations: ["A", "B"] }];
  const result = await planCatchableJourneys(
    request(),
    deps(data, { mtr: () => board("TWL", "A", "10", "A", "N") }),
  );
  assert.equal(result.journeys.length, 0);
  assert.equal(result.omitted.miss, 1);
});

test("one MTR interchange is kept only when the second train is still catchable", async () => {
  const data = index();
  data.mtr.stations = [
    { code: "A", stationId: "1", name: text("Origin"), lat: origin.lat, lng: origin.lng, lines: ["TWL"] },
    { code: "X", stationId: "2", name: text("Transfer"), lat: 22.3, lng: 114.2, lines: ["TWL", "KTL"] },
    { code: "C", stationId: "3", name: text("Dest"), lat: destination.lat, lng: destination.lng, lines: ["KTL"] },
  ];
  data.mtr.sequences = [
    { line: "TWL", direction: "UT", stations: ["A", "X"] },
    { line: "KTL", direction: "UT", stations: ["X", "C"] },
  ];
  const tooSoon = await planCatchableJourneys(
    request(),
    deps(data, {
      mtr: (line, sta) => {
        if (line === "TWL") {
          return board("TWL", sta, "8", "X", "N");
        }
        return board("KTL", sta, "2", "C", "N");
      },
    }),
  );
  assert.equal(tooSoon.journeys.length, 0);

  const caught = await planCatchableJourneys(
    request(),
    deps(data, {
      mtr: (line, sta) => {
        if (line === "TWL") {
          return board("TWL", sta, "8", "X", "N");
        }
        return board("KTL", sta, "30", "C", "Y");
      },
    }),
  );
  assert.equal(caught.journeys.length, 1);
  assert.equal(caught.journeys[0]?.journey.legs.length, 2);
  assert.equal(caught.journeys[0]?.journey.legs[1]?.route.operator === "MTR" && caught.journeys[0].journey.legs[1].route.line, "KTL");
  assert.equal(caught.journeys[0]?.journey.tags.includes("mtr-delay"), true);
  assert.ok((caught.journeys[0]?.journey.transferMin ?? 0) >= 3);
});

test("a missing map coordinate is not treated as zero", () => {
  assert.equal(readMapPoint(new URLSearchParams(), "originLat", "originLng"), null);
  assert.equal(readMapPoint(new URLSearchParams("originLat=0&originLng=0"), "originLat", "originLng")?.lat, 0);
  const point = readMapPoint(
    new URLSearchParams("originLat=22.28&originLng=114.16"),
    "originLat",
    "originLng",
  );
  assert.equal(point?.lat, 22.28);
  assert.equal(point?.lng, 114.16);
});

test("a selected route exposes its stop list and a path the map can draw", async () => {
  const board = { lat: 22.28, lng: 114.16 };
  const via = { lat: 22.2805, lng: 114.162 };
  const alight = { lat: 22.281, lng: 114.164 };
  const later = { lat: 22.2812, lng: 114.166 };
  const data = index();
  data.kmb.stops = [
    { id: "O", name: text("Origin"), lat: board.lat, lng: board.lng },
    { id: "M", name: text("Middle"), lat: via.lat, lng: via.lng },
    { id: "D", name: text("Dest"), lat: alight.lat, lng: alight.lng },
    { id: "L", name: text("Later"), lat: later.lat, lng: later.lng },
  ];
  data.kmb.variants = [
    {
      route: "12",
      bound: "O",
      serviceType: 1,
      origin: text("Origin"),
      destination: text("Dest"),
      stopIds: ["O", "M", "D", "L"],
    },
  ];
  const result = await planCatchableJourneys(
    { origin: board, destination: alight, departAt: now.toISOString() },
    deps(data, { kmb: () => [kmbRow("12", 10)] }),
  );
  const shape = result.journeys[0]?.geometry[0];
  assert.ok(shape);
  assert.deepEqual(
    shape.stops.map((stop) => stop.role),
    ["board", "via", "alight", "later"],
  );
  assert.deepEqual(shape.path, [board, via, alight, later]);
  assert.equal(shape.stops[1]?.location.lat, via.lat);
  assert.equal(shape.stops[1]?.location.lng, via.lng);
  const drawn = journeyMap(result.journeys[0] ?? null);
  assert.ok(drawn);
  assert.equal(drawn.paths.length, 1);
  assert.deepEqual(drawn.paths[0]?.points, shape.path);
  assert.equal(drawn.pins.length, 4);
  assert.equal(drawn.pins.some((pin) => pin.role === "via" && pin.location.lat === via.lat), true);
  const live = { lat: 22.2795, lng: 114.1595 };
  assert.equal(
    googleMapsWalkingUrl(via, live),
    "https://www.google.com/maps/dir/?api=1&origin=22.279500,114.159500&destination=22.280500,114.162000&travelmode=walking",
  );
  assert.equal(
    googleMapsWalkingUrl(via),
    "https://www.google.com/maps/dir/?api=1&destination=22.280500,114.162000&travelmode=walking",
  );
  assert.equal(new URL(googleMapsWalkingUrl(via)).searchParams.get("origin"), null);
});

test("the sample index plans a catchable Central to Admiralty trip", async () => {
  process.env.TRANSIT_INDEX_PATH = "/tmp/hk-smart-transit-missing-index.json";
  const catalog = loadTransitCatalog();
  assert.ok(catalog);
  assert.equal(catalog.index.source, "demo");
  const clients = createDemoClients(now);
  const result = await planCatchableJourneys(
    {
      origin: { lat: 22.2849, lng: 114.1581 },
      destination: { lat: 22.2784, lng: 114.1652 },
      departAt: now.toISOString(),
    },
    { now, catalog, ...clients },
  );
  assert.ok(result.journeys.length >= 1);
  const first = result.journeys[0]?.journey.legs[0];
  assert.equal(first?.operator, "CTB");
  assert.equal(first?.route.operator === "CTB" && first.route.route, "12");
  assert.equal(first?.catchability, "hurry");
  const sampleShape = result.journeys[0]?.geometry[0];
  assert.ok(sampleShape);
  assert.ok(sampleShape.stops.length >= 30);
  assert.equal(sampleShape.path.length, sampleShape.stops.length);
  const board = sampleShape.stops.find((stop) => stop.role === "board");
  const alight = sampleShape.stops.find((stop) => stop.role === "alight");
  assert.equal(board?.stopId, "1441");
  assert.equal(board?.name.tc, "中環 (交易廣場)");
  assert.equal(alight?.stopId, "518");
  assert.equal(alight?.name.tc, "金鐘 - 添馬街");
  assert.equal(sampleShape.stops.some((stop) => stop.role === "earlier"), true);
  assert.equal(sampleShape.stops.some((stop) => stop.role === "later"), true);
  const lats = sampleShape.path.map((point) => point.lat);
  const lngs = sampleShape.path.map((point) => point.lng);
  assert.ok(Math.max(...lats) - Math.min(...lats) > 0.005);
  assert.ok(Math.max(...lngs) - Math.min(...lngs) > 0.01);
  const kmb = result.journeys.find((item) => item.journey.legs[0]?.operator === "KMB");
  assert.ok(kmb && (kmb.geometry[0]?.stops.length ?? 0) >= 20);
  assert.equal(
    result.journeys.some((item) => item.journey.tags.includes("hurry-to-catch")),
    true,
  );
  assert.equal(
    result.journeys.some((item) => item.journey.tags.includes("gmb-possibly-full")),
    true,
  );
  assert.equal(
    result.journeys.some((item) => item.journey.tags.includes("mtr-delay")),
    true,
  );
  assert.equal(INDEX_NOT_READY.includes("npm"), false);
});

test("plan query rejects bad input and a missing index", async () => {
  assert.equal("error" in parsePlanQuery(new URLSearchParams("originLat=22")), true);
  assert.equal("error" in parsePlanQuery(new URLSearchParams("originLat=no&originLng=1&destLat=1&destLng=1")), true);
  const parsed = parsePlanQuery(
    new URLSearchParams("originLat=22.28&originLng=114.16&destLat=22.281&destLng=114.16"),
    now,
  );
  assert.ok("query" in parsed);
  const missing = await queryPlan(parsed.query, { ...deps(index()), catalog: null });
  assert.equal(missing.status, 503);
});

function board(
  line: string,
  sta: string,
  ttnt: string,
  dest: string,
  isdelay: "Y" | "N",
): MtrScheduleResponse {
  return {
    status: 1,
    message: "successful",
    sys_time: "2026-12-01 20:00:00",
    curr_time: "2026-12-01 20:00:00",
    isdelay,
    data: {
      [`${line}-${sta}`]: {
        curr_time: "2026-12-01 20:00:00",
        sys_time: "2026-12-01 20:00:00",
        UP: [{ seq: "1", dest, plat: "1", time: "20:10:00", ttnt, valid: "Y" }],
        DOWN: [{ seq: "1", dest: "OTHER", plat: "2", time: "20:04:00", ttnt: "1", valid: "Y" }],
      },
    },
  };
}
