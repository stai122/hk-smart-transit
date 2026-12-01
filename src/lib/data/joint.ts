import { haversineMeters } from "@/lib/maps";

import type { IndexCtbVariant, IndexKmbVariant, IndexStop, TransitIndex } from "./types";

/** Both ends of the two variants sit within this distance, in either orientation. */
const JOINT_TERMINAL_METRES = 400;

function point(stop: IndexStop | undefined): { lat: number; lng: number } | null {
  if (!stop || stop.lat === null || stop.lng === null) {
    return null;
  }
  return { lat: stop.lat, lng: stop.lng };
}

function terminalGap(
  kmb: IndexKmbVariant,
  ctb: IndexCtbVariant,
  kmbStops: Map<string, IndexStop>,
  ctbStops: Map<string, IndexStop>,
): number | null {
  const kmbStart = point(kmbStops.get(kmb.stopIds[0] ?? ""));
  const kmbEnd = point(kmbStops.get(kmb.stopIds[kmb.stopIds.length - 1] ?? ""));
  const ctbStart = point(ctbStops.get(ctb.stopIds[0] ?? ""));
  const ctbEnd = point(ctbStops.get(ctb.stopIds[ctb.stopIds.length - 1] ?? ""));
  if (!kmbStart || !kmbEnd || !ctbStart || !ctbEnd) {
    return null;
  }
  const aligned = Math.max(
    haversineMeters(kmbStart, ctbStart),
    haversineMeters(kmbEnd, ctbEnd),
  );
  const reversed = Math.max(
    haversineMeters(kmbStart, ctbEnd),
    haversineMeters(kmbEnd, ctbStart),
  );
  return Math.min(aligned, reversed);
}

/**
 * Route numbers run by both KMB/LWB and Citybus whose termini are the same
 * places. A shared number alone is not enough: KMB 1 and Citybus 1 are
 * different routes.
 */
export function findJointRouteNumbers(index: TransitIndex): string[] {
  const kmbStops = new Map(index.kmb.stops.map((stop) => [stop.id, stop]));
  const ctbStops = new Map(index.ctb.stops.map((stop) => [stop.id, stop]));
  const ctbByRoute = new Map<string, IndexCtbVariant[]>();
  for (const variant of index.ctb.variants) {
    const list = ctbByRoute.get(variant.route) ?? [];
    list.push(variant);
    ctbByRoute.set(variant.route, list);
  }
  const joint = new Set<string>();
  for (const variant of index.kmb.variants) {
    if (joint.has(variant.route)) {
      continue;
    }
    const others = ctbByRoute.get(variant.route);
    if (!others) {
      continue;
    }
    const matched = others.some((other) => {
      const gap = terminalGap(variant, other, kmbStops, ctbStops);
      return gap !== null && gap <= JOINT_TERMINAL_METRES;
    });
    if (matched) {
      joint.add(variant.route);
    }
  }
  return [...joint].sort((a, b) => a.localeCompare(b, "en"));
}
