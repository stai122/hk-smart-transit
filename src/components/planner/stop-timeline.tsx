"use client";

import type { GeoPoint, Operator, RouteIdentity } from "@/lib/types";
import type { BoardingCatchability } from "@/lib/types";

import { formatWalkMinutes } from "@/lib/maps/navigate";
import { operatorBadge } from "./operators";

export interface TimelineStop {
  id: string;
  seq: number;
  name: string;
  location: GeoPoint;
  operator: Operator;
  route: RouteIdentity;
  walkMin: number | null;
  catchability: BoardingCatchability | null;
}

function status(stop: TimelineStop): string {
  if (stop.catchability === "hurry") {
    return stop.walkMin === null ? "要趕" : `步行 ${formatWalkMinutes(stop.walkMin)} · 要趕`;
  }
  if (stop.catchability === "catchable") {
    return stop.walkMin === null ? "趕得及" : `步行 ${formatWalkMinutes(stop.walkMin)} · 趕得及`;
  }
  if (stop.walkMin !== null) {
    return `落車後步行 ${formatWalkMinutes(stop.walkMin)}`;
  }
  return "落車";
}

export function StopTimeline({
  stops,
  selectedId,
  onSelect,
}: {
  stops: readonly TimelineStop[];
  selectedId: string | null;
  onSelect: (stop: TimelineStop) => void;
}) {
  return (
    <ol className="stop-timeline">
      {stops.map((stop, index) => {
        const badge = operatorBadge(stop.operator, stop.route);
        return (
          <li key={`${stop.id}:${stop.seq}:${index}`}>
            {index < stops.length - 1 ? (
              <span className="stop-rail" style={{ background: badge.background }} aria-hidden="true" />
            ) : null}
            <button
              type="button"
              className="stop-node"
              aria-pressed={stop.id === selectedId}
              onClick={() => onSelect(stop)}
            >
              <span
                className="stop-seq"
                style={{ background: badge.background, color: badge.foreground }}
              >
                {stop.seq}
              </span>
              <span className="stop-copy">
                <span className="stop-name">{stop.name}</span>
                <span className="stop-meta">{status(stop)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
