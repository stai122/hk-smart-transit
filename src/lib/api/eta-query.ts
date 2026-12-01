import { haversineMeters } from "@/lib/maps";
import type { TransitCatalog } from "@/lib/data";
import type { CtbClient } from "@/lib/transit-apis/ctb";
import {
  ctbDepartures,
  gmbDepartures,
  kmbDepartures,
  mtrDepartures,
} from "@/lib/transit-apis/departures";
import type { GmbClient } from "@/lib/transit-apis/gmb";
import type { KmbLwbClient } from "@/lib/transit-apis/kmb";
import type { MtrClient } from "@/lib/transit-apis/mtr";
import type {
  BusDirection,
  EtaApiResponse,
  GmbRegion,
  MtrLineCode,
  Operator,
  OperatorError,
  OperatorNotice,
  RealtimeDeparture,
} from "@/lib/types";
import {
  directionToKmbBound,
  formatHongKongIso,
  GMB_REGIONS,
  HK_TIMEZONE,
  MTR_LINES,
} from "@/lib/types";

import { errorMessage } from "./messages";

const BUS_OPERATORS = ["KMB", "LWB", "CTB"] as const;

export interface EtaQuery {
  route: string | null;
  stopId: string | null;
  operator: Operator | null;
  direction: BusDirection | null;
  serviceType: number;
  kmbStopId: string | null;
  ctbStopId: string | null;
  region: GmbRegion | null;
  routeId: number | null;
  routeCode: string | null;
  routeSeq: number | null;
  stopSeq: number | null;
  line: MtrLineCode | null;
  sta: string | null;
  lang: "TC" | "EN";
}

export interface EtaDeps {
  now: Date;
  catalog: TransitCatalog | null;
  kmb: KmbLwbClient;
  ctb: CtbClient;
  mtr: MtrClient;
  gmb: GmbClient;
}

export type EtaQueryResult = {
  status: number;
  body: EtaApiResponse | { error: string };
};

function isOperator(value: string): value is Operator {
  return (
    value === "KMB" ||
    value === "LWB" ||
    value === "CTB" ||
    value === "MTR" ||
    value === "GMB"
  );
}

function isRegion(value: string): value is GmbRegion {
  return (GMB_REGIONS as readonly string[]).includes(value);
}

function isLine(value: string): value is MtrLineCode {
  return (MTR_LINES as readonly string[]).includes(value);
}

function parseDirection(value: string | null): BusDirection | null | "invalid" {
  if (!value) {
    return null;
  }
  const normalized = value.toLowerCase();
  if (normalized === "o" || normalized === "outbound") {
    return "outbound";
  }
  if (normalized === "i" || normalized === "inbound") {
    return "inbound";
  }
  return "invalid";
}

function parseOptionalInt(value: string | null): number | null | "invalid" {
  if (!value) {
    return null;
  }
  if (!/^\d+$/.test(value)) {
    return "invalid";
  }
  return Number(value);
}

export function parseEtaQuery(
  params: URLSearchParams,
): { query: EtaQuery } | { error: string } {
  const operatorRaw = params.get("operator")?.toUpperCase() ?? null;
  let operator: Operator | null = null;
  if (operatorRaw) {
    if (!isOperator(operatorRaw)) {
      return { error: "operator must be KMB, LWB, CTB, MTR, or GMB." };
    }
    operator = operatorRaw;
  }
  const direction = parseDirection(params.get("direction"));
  if (direction === "invalid") {
    return { error: "direction must be outbound or inbound." };
  }
  const serviceType = parseOptionalInt(params.get("serviceType")) ?? 1;
  if (serviceType === "invalid" || serviceType < 1) {
    return { error: "serviceType must be a positive integer." };
  }
  const regionRaw = params.get("region")?.toUpperCase() ?? null;
  let region: GmbRegion | null = null;
  if (regionRaw) {
    if (!isRegion(regionRaw)) {
      return { error: "region must be HKI, KLN, or NT." };
    }
    region = regionRaw;
  }
  const lineRaw = params.get("line")?.toUpperCase() ?? null;
  let line: MtrLineCode | null = null;
  if (lineRaw) {
    if (!isLine(lineRaw)) {
      return { error: "line must be one of the 10 heavy-rail codes." };
    }
    line = lineRaw;
  }
  const langRaw = (params.get("lang") ?? "TC").toUpperCase();
  if (langRaw !== "TC" && langRaw !== "EN") {
    return { error: "lang must be TC or EN." };
  }
  const sta = params.get("sta")?.toUpperCase() ?? null;
  if ((line === null) !== (sta === null) || (operator === "MTR" && (line === null || sta === null))) {
    return { error: "MTR queries need both line and sta." };
  }
  const routeId = parseOptionalInt(params.get("routeId"));
  const routeSeq = parseOptionalInt(params.get("routeSeq"));
  const stopSeq = parseOptionalInt(params.get("stopSeq"));
  if (routeId === "invalid" || routeSeq === "invalid" || stopSeq === "invalid") {
    return { error: "routeId, routeSeq, and stopSeq must be integers." };
  }
  const query: EtaQuery = {
    route: params.get("route"),
    stopId: params.get("stopId"),
    operator,
    direction,
    serviceType,
    kmbStopId: params.get("kmbStopId"),
    ctbStopId: params.get("ctbStopId"),
    region,
    routeId,
    routeCode: params.get("routeCode"),
    routeSeq,
    stopSeq,
    line,
    sta,
    lang: langRaw,
  };
  const wantsMtr = query.line !== null || query.sta !== null || query.operator === "MTR";
  const wantsGmb =
    query.operator === "GMB" ||
    query.region !== null ||
    query.routeId !== null ||
    query.routeSeq !== null;
  const wantsBus =
    query.operator === "KMB" ||
    query.operator === "LWB" ||
    query.operator === "CTB" ||
    query.kmbStopId !== null ||
    query.ctbStopId !== null ||
    (query.route !== null && !wantsGmb && query.operator !== "MTR") ||
    (query.stopId !== null && !wantsGmb && !wantsMtr);
  if (!wantsMtr && !wantsGmb && !wantsBus) {
    return {
      error:
        "Pass line and sta, a bus route and stopId, or a green-minibus region and stop.",
    };
  }
  return { query };
}

function envelope(
  now: Date,
  departures: RealtimeDeparture[],
  jointRouteNumbers: string[],
  notices: OperatorNotice[],
  errors: OperatorError[],
): EtaApiResponse {
  return {
    timezone: HK_TIMEZONE,
    generatedAt: formatHongKongIso(now),
    departures,
    jointRouteNumbers,
    notices,
    errors,
  };
}

function resolveBusStops(query: EtaQuery, catalog: TransitCatalog | null): {
  kmbStopId: string | null;
  ctbStopId: string | null;
} {
  let kmbStopId = query.kmbStopId;
  let ctbStopId = query.ctbStopId;
  const stopId = query.stopId;
  if (!stopId) {
    return { kmbStopId, ctbStopId };
  }
  if (catalog?.kmbStops.has(stopId)) {
    kmbStopId = kmbStopId ?? stopId;
  }
  if (catalog?.ctbStops.has(stopId)) {
    ctbStopId = ctbStopId ?? stopId;
  }
  if (!catalog?.kmbStops.has(stopId) && !catalog?.ctbStops.has(stopId)) {
    if (query.operator === "CTB") {
      ctbStopId = ctbStopId ?? stopId;
    } else if (query.operator === "KMB" || query.operator === "LWB" || query.operator === null) {
      kmbStopId = kmbStopId ?? stopId;
    }
  }
  return { kmbStopId, ctbStopId };
}

function closestStop(
  stops: Map<string, { lat: number | null; lng: number | null }>,
  candidates: readonly string[],
  origin: { lat: number; lng: number },
): string | null {
  let best: { id: string; metres: number } | null = null;
  for (const stopId of candidates) {
    const stop = stops.get(stopId);
    if (!stop || stop.lat === null || stop.lng === null) {
      continue;
    }
    const metres = haversineMeters(origin, { lat: stop.lat, lng: stop.lng });
    if (!best || metres < best.metres) {
      best = { id: stopId, metres };
    }
  }
  if (!best || best.metres > 400) {
    return null;
  }
  return best.id;
}

function siblingCtbStop(
  catalog: TransitCatalog,
  route: string,
  kmbStopId: string,
): string | null {
  const origin = catalog.kmbStops.get(kmbStopId);
  if (!origin || origin.lat === null || origin.lng === null) {
    return null;
  }
  const candidates = (catalog.ctbByRoute.get(route) ?? []).flatMap(
    (variant) => variant.stopIds,
  );
  return closestStop(catalog.ctbStops, candidates, {
    lat: origin.lat,
    lng: origin.lng,
  });
}

export async function queryEta(query: EtaQuery, deps: EtaDeps): Promise<EtaQueryResult> {
  if ((query.line === null) !== (query.sta === null) || (query.operator === "MTR" && (query.line === null || query.sta === null))) {
    return { status: 400, body: { error: "MTR queries need both line and sta." } };
  }

  const departures: RealtimeDeparture[] = [];
  const notices: OperatorNotice[] = [];
  const errors: OperatorError[] = [];
  const jointRouteNumbers = new Set<string>();
  const catalog = deps.catalog;
  const wantsMtr = query.line !== null && query.sta !== null;
  const wantsGmb =
    query.operator === "GMB" ||
    query.region !== null ||
    query.routeId !== null ||
    (query.routeSeq !== null && query.operator !== "KMB" && query.operator !== "LWB" && query.operator !== "CTB" && query.operator !== "MTR");
  const wantsBus =
    !wantsGmb &&
    query.operator !== "MTR" &&
    (query.operator === "KMB" ||
      query.operator === "LWB" ||
      query.operator === "CTB" ||
      query.route !== null ||
      query.stopId !== null ||
      query.kmbStopId !== null ||
      query.ctbStopId !== null);

  const tasks: Promise<void>[] = [];
  if (wantsMtr && query.line && query.sta) {
    tasks.push(fetchMtr(query.line, query.sta));
  }
  if (wantsGmb) {
    tasks.push(fetchGmb());
  }
  if (wantsBus) {
    tasks.push(fetchBuses());
  }
  await Promise.all(tasks);

  const body = envelope(deps.now, departures, [...jointRouteNumbers].sort(), notices, errors);
  if (departures.length === 0 && notices.length === 0 && errors.length > 0) {
    return { status: 502, body };
  }
  return { status: 200, body };

  async function fetchMtr(line: MtrLineCode, sta: string): Promise<void> {
    try {
      const payload = await deps.mtr.getSchedule({ line, sta, lang: query.lang });
      const parsed = mtrDepartures(payload, line, sta);
      departures.push(...parsed.departures);
      const routine = parsed.message.trim().toLowerCase() === "successful";
      if (parsed.serviceStatus === 0 || parsed.isDelay || (parsed.message.trim() !== "" && !routine)) {
        notices.push({
          operator: "MTR",
          message:
            parsed.message && !routine
              ? parsed.message
              : parsed.isDelay
                ? "MTR reports a delay."
                : "MTR special service.",
          serviceStatus: parsed.serviceStatus,
        });
      }
    } catch (error) {
      errors.push({ operator: "MTR", message: errorMessage(error) });
    }
  }

  async function fetchGmb(): Promise<void> {
    try {
      if (query.routeId !== null && query.routeSeq !== null && query.stopSeq !== null) {
        const known = catalog?.gmbById.get(query.routeId);
        const region = query.region ?? known?.region ?? null;
        const routeCode = query.routeCode ?? known?.routeCode ?? null;
        if (!region || !routeCode) {
          errors.push({
            operator: "GMB",
            message:
              "region and routeCode are required when this route is not in the local index.",
          });
          return;
        }
        const payload = await deps.gmb.getRouteStopEta(
          query.routeId,
          query.routeSeq,
          query.stopSeq,
        );
        departures.push(
          ...gmbDepartures({
            etas: payload.data.eta,
            stopId: String(payload.data.stop_id ?? query.stopId ?? ""),
            stopSeq: query.stopSeq,
            routeId: query.routeId,
            routeSeq: query.routeSeq,
            region,
            routeCode,
            now: deps.now,
            observedAt: payload.generated_timestamp ?? deps.now.toISOString(),
          }),
        );
        return;
      }
      if (!query.stopId) {
        errors.push({
          operator: "GMB",
          message: "Pass stopId, or routeId, routeSeq, and stopSeq.",
        });
        return;
      }
      const payload = await deps.gmb.getStopEta(Number(query.stopId));
      for (const entry of payload.data ?? []) {
        const known = catalog?.gmbById.get(entry.route_id);
        const region = known?.region ?? query.region;
        const routeCode = known?.routeCode ?? query.routeCode;
        if (!region || !routeCode) {
          errors.push({
            operator: "GMB",
            message: `Route ${entry.route_id} is missing from the local index.`,
          });
          continue;
        }
        if (query.routeId !== null && entry.route_id !== query.routeId) {
          continue;
        }
        if (query.routeCode && routeCode !== query.routeCode) {
          continue;
        }
        departures.push(
          ...gmbDepartures({
            etas: entry.eta,
            stopId: query.stopId,
            stopSeq: entry.stop_seq,
            routeId: entry.route_id,
            routeSeq: entry.route_seq,
            region,
            routeCode,
            now: deps.now,
            observedAt: payload.generated_timestamp ?? deps.now.toISOString(),
          }),
        );
      }
    } catch (error) {
      errors.push({ operator: "GMB", message: errorMessage(error) });
    }
  }

  async function fetchBuses(): Promise<void> {
    const stops = resolveBusStops(query, catalog);
    let kmbStopId = stops.kmbStopId;
    let ctbStopId = stops.ctbStopId;
    const route = query.route;
    const joint = route ? (catalog?.jointRouteNumbers.has(route) ?? false) : false;
    if (joint && route) {
      jointRouteNumbers.add(route);
    }
    const includeKmb = query.operator === null || query.operator === "KMB" || query.operator === "LWB";
    const includeCtb = query.operator === null || query.operator === "CTB";
    if (
      includeCtb &&
      joint &&
      route &&
      !ctbStopId &&
      kmbStopId &&
      catalog
    ) {
      ctbStopId = siblingCtbStop(catalog, route, kmbStopId);
    }
    if (
      includeKmb &&
      joint &&
      route &&
      !kmbStopId &&
      ctbStopId &&
      catalog
    ) {
      kmbStopId = siblingKmbStop(catalog, route, ctbStopId);
    }

    const calls: Promise<void>[] = [];
    if (includeKmb && (query.operator !== null || kmbStopId)) {
      calls.push(fetchKmb(kmbStopId, joint));
    }
    if (joint && includeCtb && !ctbStopId) {
      notices.push({
        operator: "CTB",
        message: "No Citybus stop matched this jointly operated route.",
      });
    }
    if (includeCtb && (query.operator === "CTB" || ctbStopId || (query.operator === null && !kmbStopId))) {
      calls.push(fetchCtb(ctbStopId, joint));
    }
    if (calls.length === 0) {
      errors.push({
        operator: query.operator && (BUS_OPERATORS as readonly string[]).includes(query.operator)
          ? query.operator
          : "KMB",
        message: "stopId is required for a bus ETA.",
      });
      return;
    }
    await Promise.all(calls);
  }

  async function fetchKmb(stopId: string | null, joint: boolean): Promise<void> {
    const operator: Operator = query.operator === "LWB" ? "LWB" : "KMB";
    if (!stopId) {
      errors.push({ operator, message: "stopId is required for KMB/LWB ETAs." });
      return;
    }
    try {
      const payload = query.route
        ? await deps.kmb.getRouteEta(stopId, query.route, query.serviceType)
        : await deps.kmb.getStopEta(stopId);
      let rows = payload.data ?? [];
      if (query.operator === "LWB") {
        rows = rows.filter((row) => row.co === "LWB");
      } else if (query.operator === "KMB") {
        rows = rows.filter((row) => row.co === "KMB");
      }
      if (query.route) {
        rows = rows.filter((row) => row.route === query.route);
      }
      if (query.direction) {
        const bound = directionToKmbBound(query.direction);
        rows = rows.filter((row) => row.dir === bound);
      }
      departures.push(
        ...kmbDepartures(rows, stopId, deps.now, false).map((departure) => {
          const routeNumber =
            departure.route.operator === "KMB" || departure.route.operator === "LWB"
              ? departure.route.route
              : null;
          const isJoint = routeNumber
            ? (catalog?.jointRouteNumbers.has(routeNumber) ?? joint)
            : joint;
          if (isJoint && routeNumber) {
            jointRouteNumbers.add(routeNumber);
          }
          return { ...departure, jointRoute: isJoint };
        }),
      );
    } catch (error) {
      errors.push({ operator, message: errorMessage(error) });
    }
  }

  async function fetchCtb(stopId: string | null, joint: boolean): Promise<void> {
    if (!stopId) {
      errors.push({ operator: "CTB", message: "stopId is required for Citybus ETAs." });
      return;
    }
    const routes = query.route
      ? [query.route]
      : (catalog?.ctbAtStop.get(stopId) ?? [])
          .map((visit) => visit.route)
          .filter((value, index, all) => all.indexOf(value) === index)
          .slice(0, 4);
    if (routes.length === 0) {
      errors.push({
        operator: "CTB",
        message: "route is required for Citybus when the stop is not in the local index.",
      });
      return;
    }
    await Promise.all(
      routes.map(async (route) => {
        try {
          const payload = await deps.ctb.getRouteStopEta(stopId, route);
          let rows = payload.data ?? [];
          if (query.direction) {
            const bound = directionToKmbBound(query.direction);
            rows = rows.filter((row) => row.dir === bound);
          }
          departures.push(
            ...ctbDepartures(rows, deps.now, joint || (catalog?.jointRouteNumbers.has(route) ?? false)),
          );
          if (catalog?.jointRouteNumbers.has(route)) {
            jointRouteNumbers.add(route);
          }
        } catch (error) {
          errors.push({ operator: "CTB", message: errorMessage(error) });
        }
      }),
    );
  }
}

function siblingKmbStop(
  catalog: TransitCatalog,
  route: string,
  ctbStopId: string,
): string | null {
  const origin = catalog.ctbStops.get(ctbStopId);
  if (!origin || origin.lat === null || origin.lng === null) {
    return null;
  }
  const candidates = (catalog.kmbByRoute.get(route) ?? []).flatMap(
    (variant) => variant.stopIds,
  );
  return closestStop(catalog.kmbStops, candidates, {
    lat: origin.lat,
    lng: origin.lng,
  });
}
