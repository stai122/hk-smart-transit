import type { Operator, PlannedJourney, RealtimeDeparture } from "@/lib/types";

import type { MapJourney, MapPin } from "./transit-map";
import type { TimelineStop } from "./stop-timeline";
import { placeName } from "./place";
import { operatorBadge } from "./operators";
import type { EtaWarning } from "./eta-row";

export function stopPinId(operator: Operator, stopId: string): string {
  return `${operator}:${stopId}`;
}

export function journeyTimeline(item: PlannedJourney): TimelineStop[] {
  const stops: TimelineStop[] = [];
  item.geometry.forEach((shape, index) => {
    const leg = item.journey.legs[index];
    if (!leg) {
      return;
    }
    const boardSeq = leg.stopSeq ?? index * 2 + 1;
    const hop = Math.max(1, shape.path.length - 1);
    const last = index === item.geometry.length - 1;
    stops.push({
      id: stopPinId(leg.operator, shape.boardStopId),
      seq: boardSeq,
      name: placeName(shape.boardName),
      location: shape.board,
      operator: leg.operator,
      route: leg.route,
      walkMin: leg.walkToStopMin,
      catchability: leg.catchability,
    });
    stops.push({
      id: stopPinId(leg.operator, shape.alightStopId),
      seq: boardSeq + hop,
      name: placeName(shape.alightName),
      location: shape.alight,
      operator: leg.operator,
      route: leg.route,
      walkMin: last ? item.journey.walkToDestinationMin : null,
      catchability: null,
    });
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
      return { points: [...shape.path], color };
    }),
    pins: item.geometry.flatMap((shape, index) => {
      const leg = item.journey.legs[index];
      if (!leg) {
        return [];
      }
      const pins: MapPin[] = [
        {
          id: stopPinId(leg.operator, shape.boardStopId),
          operator: leg.operator,
          route: leg.route,
          name: placeName(shape.boardName),
          location: shape.board,
        },
      ];
      if (index === item.geometry.length - 1) {
        pins.push({
          id: stopPinId(leg.operator, shape.alightStopId),
          operator: leg.operator,
          route: leg.route,
          name: placeName(shape.alightName),
          location: shape.alight,
        });
      }
      return pins;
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
