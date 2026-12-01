import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ctbDepartures,
  gmbDepartures,
  kmbDepartures,
  minutesUntil,
  mtrDepartures,
} from "./departures";
import type { KmbEtaRaw } from "./kmb/types";
import type { MtrScheduleResponse } from "./mtr/types";

const now = new Date("2026-12-01T12:00:00.000Z");

test("minutesUntil stays null when the feed has no ETA", () => {
  assert.equal(minutesUntil(null, now), null);
  assert.equal(minutesUntil("not-a-date", now), null);
  assert.equal(minutesUntil("2026-12-01T12:12:00.000Z", now), 12);
});

test("KMB and LWB rows keep the company code and a null ETA", () => {
  const rows: KmbEtaRaw[] = [
    {
      co: "LWB",
      route: "A33",
      dir: "O",
      service_type: 1,
      seq: 2,
      dest_tc: "機場",
      dest_sc: "机场",
      dest_en: "Airport",
      eta_seq: 1,
      eta: null,
      rmk_tc: "",
      rmk_sc: "",
      rmk_en: "",
      data_timestamp: "2026-12-01T12:00:00+08:00",
    },
  ];
  const [departure] = kmbDepartures(rows, "STOP1", now, false);
  assert.ok(departure);
  assert.equal(departure.operator, "LWB");
  assert.equal(departure.etaMin, null);
  assert.equal(departure.etaAt, null);
  assert.equal(departure.remarks, null);
  assert.equal(departure.route.operator, "LWB");
  if (departure.route.operator === "LWB") {
    assert.equal(departure.route.serviceType, 1);
    assert.equal(departure.route.direction, "outbound");
  }
});

test("MTR keeps four trains, branch dest, delay, and status 0", () => {
  const live: MtrScheduleResponse = {
    status: 1,
    message: "successful",
    sys_time: "2026-12-01 20:00:00",
    curr_time: "2026-12-01 20:00:00",
    isdelay: "Y",
    data: {
      "EAL-SHT": {
        curr_time: "2026-12-01 20:00:00",
        sys_time: "2026-12-01 20:00:00",
        UP: [
          { seq: "1", dest: "LOW", plat: "1", time: "20:02:00", ttnt: "2", valid: "Y" },
          { seq: "2", dest: "LMC", plat: "2", time: "20:06:00", ttnt: "6", valid: "Y" },
          { seq: "3", dest: "LOW", plat: "1", time: "20:10:00", ttnt: "10", valid: "Y" },
          { seq: "4", dest: "SHS", plat: "1", time: "20:14:00", ttnt: "14", valid: "Y" },
          { seq: "5", dest: "LOW", plat: "1", time: "20:20:00", ttnt: "20", valid: "Y" },
        ],
        DOWN: [],
      },
    },
  };
  const parsed = mtrDepartures(live, "EAL", "SHT");
  assert.equal(parsed.departures.length, 4);
  assert.equal(parsed.isDelay, true);
  assert.deepEqual(
    parsed.departures.map((departure) => departure.mtr?.dest),
    ["LOW", "LMC", "LOW", "SHS"],
  );
  assert.equal(parsed.departures[0]?.mtr?.plat, "1");
  assert.equal(parsed.departures[0]?.mtr?.ttnt, 2);
  assert.equal(parsed.departures[0]?.route.operator === "MTR" && parsed.departures[0].route.direction, "UP");

  const special = mtrDepartures(
    {
      status: 0,
      message: "Special arrangement",
      sys_time: "2026-12-01 20:00:00",
      curr_time: "2026-12-01 20:00:00",
      isdelay: "N",
    },
    "TKL",
    "NOP",
  );
  assert.equal(special.serviceStatus, 0);
  assert.deepEqual(special.departures, []);
  assert.equal(special.message, "Special arrangement");
});

test("GMB departures keep region and route id apart from the public number", () => {
  const rows = gmbDepartures({
    etas: [
      {
        eta_seq: 1,
        diff: 5,
        timestamp: "2026-12-01T12:05:00+08:00",
        remarks_en: null,
        remarks_tc: null,
        remarks_sc: null,
      },
    ],
    stopId: "88",
    stopSeq: 3,
    routeId: 10,
    routeSeq: 1,
    region: "HKI",
    routeCode: "1",
    now,
    observedAt: "2026-12-01T12:00:00+08:00",
  });
  assert.equal(rows[0]?.route.operator, "GMB");
  if (rows[0]?.route.operator === "GMB") {
    assert.equal(rows[0].route.region, "HKI");
    assert.equal(rows[0].route.routeId, 10);
    assert.equal(rows[0].route.routeCode, "1");
  }
  assert.equal(rows[0]?.stopSeq, 3);
  assert.equal(rows[0]?.etaMin, 5);
});

test("Citybus null ETA is not replaced", () => {
  const [departure] = ctbDepartures(
    [
      {
        co: "CTB",
        route: "1",
        dir: "I",
        seq: 4,
        stop: "001027",
        dest_tc: "中環",
        dest_sc: "中环",
        dest_en: "Central",
        eta_seq: 1,
        eta: null,
        rmk_tc: "",
        rmk_sc: "",
        rmk_en: "",
        data_timestamp: "2026-12-01T12:00:00+08:00",
      },
    ],
    now,
    true,
  );
  assert.equal(departure?.etaMin, null);
  assert.equal(departure?.jointRoute, true);
  assert.equal(departure?.route.operator === "CTB" && departure.route.direction, "inbound");
});
