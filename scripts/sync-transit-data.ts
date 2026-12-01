/**
 * Build data/transit/index.json from the official static feeds.
 *
 *   npm run sync
 *   npm run sync -- --only kmb,mtr
 *
 * Green-minibus and Citybus calls are pooled so the public APIs are not flooded.
 * KMB/LWB static data is three bulk responses. MTR lines come from the official
 * CSV. That file has no coordinates, so latitude and longitude are joined from
 * OpenStreetMap subway stations whose `ref` matches the CSV station code.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import { findJointRouteNumbers } from "../src/lib/data/joint";
import type {
  IndexCtbVariant,
  IndexGmbRoute,
  IndexKmbVariant,
  IndexMtrRideEdge,
  IndexMtrSequence,
  IndexMtrStation,
  IndexStop,
  TransitIndex,
} from "../src/lib/data/types";
import { emptyTransitIndex } from "../src/lib/data/types";
import { MTR_LINES_CSV_URL } from "../src/lib/transit-apis/endpoints";
import { fetchText, TransitHttpError } from "../src/lib/transit-apis/http";
import { ctbClient } from "../src/lib/transit-apis/ctb/live";
import { gmbClient } from "../src/lib/transit-apis/gmb/live";
import {
  kmbLwbClient,
  listAllKmbRouteStops,
  listAllKmbStops,
} from "../src/lib/transit-apis/kmb/live";
import type { LocalizedText, MtrLineCode } from "../src/lib/types";
import { GMB_REGIONS, MTR_LINES } from "../src/lib/types";

import { parseCsv } from "./sync/csv";
import { createPool, sleep } from "./sync/pool";

const OUTPUT = path.join(process.cwd(), "data", "transit", "index.json");
const GMB_CONCURRENCY = 1;
const GMB_GAP_MS = 350;
const CTB_CONCURRENCY = 6;
const CTB_GAP_MS = 40;

function localized(en: string, tc: string, sc?: string): LocalizedText {
  return { en, tc, sc: sc && sc.length > 0 ? sc : tc };
}

function isLine(value: string): value is MtrLineCode {
  return (MTR_LINES as readonly string[]).includes(value);
}

async function withRetry<T>(label: string, task: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      last = error;
      const status = error instanceof TransitHttpError ? error.status : 0;
      const retryable = status === 0 || status === 403 || status === 429 || status >= 500;
      if (!retryable) {
        throw error;
      }
      const wait = status === 403 ? 12_000 : 500 * attempt;
      console.warn(`${label} failed (${attempt}/4, HTTP ${status || "network"}), retrying in ${wait}ms`);
      await sleep(wait);
    }
  }
  throw last;
}

function readOnly(): Set<string> {
  const flag = process.argv.indexOf("--only");
  if (flag === -1) {
    return new Set(["kmb", "ctb", "mtr", "gmb"]);
  }
  const value = process.argv[flag + 1] ?? "";
  return new Set(
    value
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter((item) => item.length > 0),
  );
}

function readExisting(): TransitIndex {
  try {
    const parsed = JSON.parse(readFileSync(OUTPUT, "utf8")) as TransitIndex;
    if (parsed.version === 1) {
      return parsed;
    }
  } catch {
    // A missing index is the first-run case.
  }
  return emptyTransitIndex(new Date().toISOString());
}

async function syncKmb(): Promise<{ stops: IndexStop[]; variants: IndexKmbVariant[] }> {
  console.log("KMB/LWB: downloading route, stop, and route-stop lists");
  const [routes, stops, routeStops] = await Promise.all([
    kmbLwbClient.listRoutes(),
    listAllKmbStops(),
    listAllKmbRouteStops(),
  ]);
  const grouped = new Map<string, { seq: number; stop: string }[]>();
  for (const row of routeStops.data) {
    const key = `${row.route}|${row.bound}|${row.service_type}`;
    const list = grouped.get(key) ?? [];
    list.push({ seq: Number(row.seq), stop: row.stop });
    grouped.set(key, list);
  }
  const variants: IndexKmbVariant[] = routes.data.map((route) => {
    const key = `${route.route}|${route.bound}|${route.service_type}`;
    const ordered = (grouped.get(key) ?? []).sort((a, b) => a.seq - b.seq);
    return {
      route: route.route,
      bound: route.bound,
      serviceType: Number(route.service_type),
      origin: localized(route.orig_en, route.orig_tc, route.orig_sc),
      destination: localized(route.dest_en, route.dest_tc, route.dest_sc),
      stopIds: ordered.map((row) => row.stop),
    };
  });
  const indexStops: IndexStop[] = stops.data.map((stop) => ({
    id: stop.stop,
    name: localized(stop.name_en, stop.name_tc, stop.name_sc),
    lat: Number(stop.lat),
    lng: Number(stop.long),
  }));
  console.log(`KMB/LWB: ${variants.length} variants, ${indexStops.length} stops`);
  return { stops: indexStops, variants };
}

async function syncCtb(): Promise<{ stops: IndexStop[]; variants: IndexCtbVariant[] }> {
  console.log("Citybus: downloading the route list");
  const routes = await ctbClient.listRoutes();
  const pool = createPool(CTB_CONCURRENCY);
  const variants: IndexCtbVariant[] = [];
  const stopIds = new Set<string>();
  let done = 0;
  await Promise.all(
    routes.data.map((route) =>
      pool(async () => {
        await sleep(CTB_GAP_MS);
        for (const direction of ["outbound", "inbound"] as const) {
          try {
            const response = await withRetry(
              `CTB ${route.route} ${direction}`,
              () => ctbClient.listRouteStops(route.route, direction),
            );
            const ordered = [...(response.data ?? [])].sort((a, b) => a.seq - b.seq);
            if (ordered.length === 0) {
              continue;
            }
            for (const stop of ordered) {
              stopIds.add(stop.stop);
            }
            const forward = direction === "outbound";
            variants.push({
              route: route.route,
              direction,
              origin: localized(
                forward ? route.orig_en : route.dest_en,
                forward ? route.orig_tc : route.dest_tc,
                forward ? route.orig_sc : route.dest_sc,
              ),
              destination: localized(
                forward ? route.dest_en : route.orig_en,
                forward ? route.dest_tc : route.orig_tc,
                forward ? route.dest_sc : route.orig_sc,
              ),
              stopIds: ordered.map((stop) => stop.stop),
            });
          } catch (error) {
            console.warn(`CTB ${route.route} ${direction} skipped: ${String(error)}`);
          }
        }
        done += 1;
        if (done % 50 === 0) {
          console.log(`Citybus routes ${done}/${routes.data.length}`);
        }
      }),
    ),
  );
  console.log(`Citybus: fetching ${stopIds.size} stop records`);
  const stops: IndexStop[] = [];
  let stopsDone = 0;
  await Promise.all(
    [...stopIds].map((stopId) =>
      pool(async () => {
        await sleep(CTB_GAP_MS);
        try {
          const response = await withRetry(`CTB stop ${stopId}`, () =>
            ctbClient.getStop(stopId),
          );
          const stop = response.data;
          stops.push({
            id: stop.stop,
            name: localized(stop.name_en, stop.name_tc, stop.name_sc),
            lat: Number(stop.lat),
            lng: Number(stop.long),
          });
        } catch (error) {
          console.warn(`CTB stop ${stopId} skipped: ${String(error)}`);
        }
        stopsDone += 1;
        if (stopsDone % 200 === 0) {
          console.log(`Citybus stops ${stopsDone}/${stopIds.size}`);
        }
      }),
    ),
  );
  console.log(`Citybus: ${variants.length} variants, ${stops.length} stops`);
  return { stops, variants };
}

async function syncGmb(
  checkpoint?: (partial: { stops: IndexStop[]; routes: IndexGmbRoute[] }) => void,
): Promise<{ stops: IndexStop[]; routes: IndexGmbRoute[] }> {
  const pool = createPool(GMB_CONCURRENCY);
  const routes: IndexGmbRoute[] = [];
  const names = new Map<string, LocalizedText>();
  for (const region of GMB_REGIONS) {
    const list = await withRetry(`GMB ${region} list`, () => gmbClient.listRouteCodes(region));
    const codes = list.data.routes;
    console.log(`GMB ${region}: ${codes.length} route codes`);
    let done = 0;
    await Promise.all(
      codes.map((routeCode) =>
        pool(async () => {
          await sleep(GMB_GAP_MS);
          try {
            const detail = await withRetry(`GMB ${region} ${routeCode}`, () =>
              gmbClient.getRoute(region, routeCode),
            );
            for (const item of detail.data ?? []) {
              const directions = [];
              for (const direction of item.directions) {
                await sleep(GMB_GAP_MS);
                const stopList = await withRetry(
                  `GMB stops ${item.route_id}/${direction.route_seq}`,
                  () => gmbClient.listRouteStops(item.route_id, direction.route_seq),
                );
                const stops = stopList.data.route_stops ?? [];
                for (const stop of stops) {
                  names.set(
                    String(stop.stop_id),
                    localized(stop.name_en, stop.name_tc, stop.name_sc),
                  );
                }
                directions.push({
                  routeSeq: direction.route_seq,
                  origin: localized(direction.orig_en, direction.orig_tc, direction.orig_sc),
                  destination: localized(direction.dest_en, direction.dest_tc, direction.dest_sc),
                  stops: stops.map((stop) => ({
                    stopSeq: stop.stop_seq,
                    stopId: String(stop.stop_id),
                  })),
                });
              }
              routes.push({
                region: item.region,
                routeId: item.route_id,
                routeCode: item.route_code,
                description: localized(
                  item.description_en,
                  item.description_tc,
                  item.description_sc,
                ),
                directions,
              });
            }
          } catch (error) {
            console.warn(`GMB ${region} ${routeCode} skipped: ${String(error)}`);
          }
          done += 1;
          if (done % 25 === 0) {
            console.log(`GMB ${region} ${done}/${codes.length}`);
          }
        }),
      ),
    );
    checkpoint?.({
      routes: [...routes],
      stops: [...names.entries()].map(([id, name]) => ({
        id,
        name,
        lat: null,
        lng: null,
      })),
    });
    console.log(`GMB ${region} checkpoint: ${routes.length} routes`);
  }
  console.log(`GMB: fetching ${names.size} stop coordinates`);
  const stops: IndexStop[] = [];
  let done = 0;
  await Promise.all(
    [...names.entries()].map(([stopId, name]) =>
      pool(async () => {
        await sleep(GMB_GAP_MS);
        try {
          const response = await withRetry(`GMB stop ${stopId}`, () =>
            gmbClient.getStop(Number(stopId)),
          );
          const wgs = response.data.coordinates?.wgs84;
          stops.push({
            id: stopId,
            name,
            lat: wgs?.latitude ?? null,
            lng: wgs?.longitude ?? null,
          });
        } catch (error) {
          console.warn(`GMB stop ${stopId} skipped: ${String(error)}`);
          stops.push({ id: stopId, name, lat: null, lng: null });
        }
        done += 1;
        if (done % 200 === 0) {
          console.log(`GMB stops ${done}/${names.size}`);
        }
      }),
    ),
  );
  console.log(`GMB: ${routes.length} routes, ${stops.length} stops`);
  return { stops, routes };
}

async function syncMtr(): Promise<TransitIndex["mtr"]> {
  console.log("MTR: downloading the lines and stations CSV");
  const csv = await fetchText(MTR_LINES_CSV_URL);
  const rows = parseCsv(csv);
  const stations = new Map<string, IndexMtrStation>();
  const grouped = new Map<string, { sequence: number; code: string }[]>();
  for (const row of rows) {
    const line = row["Line Code"] ?? "";
    if (!isLine(line)) {
      continue;
    }
    const code = row["Station Code"] ?? "";
    const direction = row.Direction === "UT" ? "UT" : "DT";
    const existing = stations.get(code);
    if (!existing) {
      stations.set(code, {
        code,
        stationId: row["Station ID"] ?? "",
        name: localized(row["English Name"] ?? code, row["Chinese Name"] ?? code),
        lat: null,
        lng: null,
        lines: [line],
      });
    } else if (!existing.lines.includes(line)) {
      existing.lines.push(line);
    }
    const key = `${line}|${direction}`;
    const list = grouped.get(key) ?? [];
    list.push({ sequence: Number(row.Sequence), code });
    grouped.set(key, list);
  }
  let coordinateSource =
    "Official mtr_lines_and_stations.csv has no lat/lng columns. Coordinates were not joined.";
  const overpassBody =
    `[out:json][timeout:90];node["railway"="station"](22.13,113.80,22.58,114.45);out body;`;
  const overpassEndpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];
  let joined = 0;
  for (const endpoint of overpassEndpoints) {
    if (joined > 0) {
      break;
    }
    try {
      const overpass = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "text/plain",
          "user-agent": "hk-smart-transit",
        },
        body: overpassBody,
        signal: AbortSignal.timeout(120_000),
      });
      if (!overpass.ok) {
        throw new Error(`${endpoint} HTTP ${overpass.status}`);
      }
      const payload = (await overpass.json()) as {
        elements?: { lat?: number; lon?: number; tags?: { ref?: string } }[];
      };
      for (const element of payload.elements ?? []) {
        const ref = element.tags?.ref;
        const station = ref ? stations.get(ref) : undefined;
        if (!station || element.lat === undefined || element.lon === undefined) {
          continue;
        }
        station.lat = element.lat;
        station.lng = element.lon;
        joined += 1;
      }
      coordinateSource = `Joined ${joined} station coordinates from OpenStreetMap railway=station nodes whose ref matches the official CSV station code. The CSV itself has no lat/lng columns.`;
      console.log(`MTR: joined ${joined} coordinates via ${endpoint}`);
    } catch (error) {
      console.warn(`MTR coordinate join via ${endpoint} failed: ${String(error)}`);
    }
  }
  const sequences: IndexMtrSequence[] = [];
  const rideEdges: IndexMtrRideEdge[] = [];
  for (const [key, list] of grouped) {
    const [line, direction] = key.split("|") as [MtrLineCode, "DT" | "UT"];
    const ordered = list.sort((a, b) => a.sequence - b.sequence).map((item) => item.code);
    sequences.push({ line, direction, stations: ordered });
    for (let index = 0; index < ordered.length - 1; index += 1) {
      const from = ordered[index];
      const to = ordered[index + 1];
      if (from && to) {
        rideEdges.push({ from, to, line, direction });
      }
    }
  }
  const stationList = [...stations.values()];
  console.log(`MTR: ${stationList.length} stations, ${rideEdges.length} ride edges`);
  return {
    linesCsv: MTR_LINES_CSV_URL,
    coordinateSource,
    stations: stationList,
    sequences,
    rideEdges,
    interchanges: stationList
      .filter((station) => station.lines.length > 1)
      .map((station) => ({ station: station.code, lines: station.lines })),
  };
}

function jointRouteNumbers(index: TransitIndex): string[] {
  return findJointRouteNumbers(index);
}

function writeIndex(index: TransitIndex): void {
  mkdirSync(path.dirname(OUTPUT), { recursive: true });
  const temporary = `${OUTPUT}.tmp`;
  writeFileSync(temporary, JSON.stringify(index));
  renameSync(temporary, OUTPUT);
}

function publish(index: TransitIndex): void {
  index.generatedAt = new Date().toISOString();
  index.jointRouteNumbers = jointRouteNumbers(index);
  writeIndex(index);
  console.log(
    `Wrote ${OUTPUT} (${index.kmb.stops.length} KMB stops, ${index.ctb.stops.length} CTB stops, ${index.gmb.stops.length} GMB stops, ${index.mtr.stations.length} MTR stations, ${index.jointRouteNumbers.length} joint route numbers)`,
  );
}

async function main(): Promise<void> {
  const only = readOnly();
  const index = readExisting();
  if (only.has("kmb")) {
    index.kmb = await syncKmb();
    publish(index);
  }
  if (only.has("mtr")) {
    index.mtr = await syncMtr();
    publish(index);
  }
  if (only.has("ctb")) {
    index.ctb = await syncCtb();
    publish(index);
  }
  if (only.has("gmb")) {
    index.gmb = await syncGmb((partial) => {
      index.gmb = partial;
      publish(index);
    });
    publish(index);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
