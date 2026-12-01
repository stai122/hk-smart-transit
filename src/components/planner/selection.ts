import type { Operator, PlanRouteStop, PlannedJourney, RealtimeDeparture } from "@/lib/types";

import type { MapJourney } from "./transit-map";
import type { TimelineStop } from "./stop-timeline";
import { placeName } from "./place";
import { operatorBadge } from "./operators";
import type { EtaWarning } from "./eta-row";

export function stopPinId(operator: Operator, stopId: string): string {
  return `${operator}:${stopId}`;
}

function fallbackStops(shape: PlannedJourney["geometry"][number]): PlanRouteStop[] {
  return [
    {
      stopId: shape.boardStopId,
      seq: 1,
      name: shape.boardName,
      location: shape.board,
      role: "board",
    },
    {
      stopId: shape.alightStopId,
      seq: 2,
      name: shape.alightName,
      location: shape.alight,
      role: "alight",
    },
  ];
}

export function directionStops(shape: PlannedJourney["geometry"][number]): PlanRouteStop[] {
  return shape.stops.length > 0 ? shape.stops : fallbackStops(shape);
}

export function journeyTimeline(item: PlannedJourney): TimelineStop[] {
  const stops: TimelineStop[] = [];
  item.geometry.forEach((shape, index) => {
    const leg = item.journey.legs[index];
    if (!leg) {
      return;
    }
    const last = index === item.geometry.length - 1;
    for (const stop of directionStops(shape)) {
      stops.push({
        id: stopPinId(leg.operator, stop.stopId),
        seq: stop.seq,
        name: placeName(stop.name),
        location: stop.location,
        operator: leg.operator,
        route: leg.route,
        role: stop.role,
        walkMin:
          stop.role === "board"
            ? leg.walkToStopMin
            : stop.role === "alight" && last
              ? item.journey.walkToDestinationMin
              : null,
        catchability: stop.role === "board" ? leg.catchability : null,
      });
    }
  });
  return stops;
}

export function journeyMap(item: PlannedJourney | null): MapJourney | null {
  if (!item) {
    return null;
  }
  return {
    id: item.journey.id,
    paths: item.geometry.map((shape, index) => {
      const leg = item.journey.legs[index];
      const color = leg ? operatorBadge(leg.operator, leg.route).background : "#2563EB";
      const points = shape.path.length >= 2 ? shape.path : directionStops(shape).map((stop) => stop.location);
      return { points: [...points], color };
    }),
    pins: item.geometry.flatMap((shape, index) => {
      const leg = item.journey.legs[index];
      if (!leg) {
        return [];
      }
      return directionStops(shape).map((stop) => ({
        id: stopPinId(leg.operator, stop.stopId),
        operator: leg.operator,
        route: leg.route,
        name: placeName(stop.name),
        location: stop.location,
        role: stop.role,
      }));
    }),
  };
}

const FULL_REMARK = /(?:^|[^a-z])full(?:[^a-z]|$)|no seat|滿座|客滿|滿員|座位已滿/i;

export function departureWarning(row: RealtimeDeparture): EtaWarning | null {
  if (row.mtr?.isDelay) {
    return { label: "延誤", tone: "delay" };
  }
  if (row.mtr && row.mtr.serviceStatus === 0) {
    return { label: "特別班次", tone: "delay" };
  }
  const remarks = row.remarks ? `${row.remarks.en}\n${row.remarks.tc}\n${row.remarks.sc}` : "";
  if (row.operator === "GMB" && ((row.stopSeq !== null && row.stopSeq > 1) || FULL_REMARK.test(remarks))) {
    return { label: "或滿座", tone: "full" };
  }
  if (row.etaMin === null) {
    return { label: "暫無到站", tone: "none" };
  }
  return null;
}
