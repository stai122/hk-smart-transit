"use client";

import type { GeoPoint, Operator, PlanStopRole, RouteIdentity } from "@/lib/types";
import type { BoardingCatchability } from "@/lib/types";

import { formatWalkMinutes } from "@/lib/maps/navigate";

import { NavigateLink } from "./navigate-link";
import { operatorBadge } from "./operators";

export interface TimelineStop {
  id: string;
  seq: number;
  name: string;
  location: GeoPoint;
  operator: Operator;
  route: RouteIdentity;
  role: PlanStopRole;
  walkMin: number | null;
  catchability: BoardingCatchability | null;
}

function status(stop: TimelineStop): string {
  if (stop.role === "board") {
    const walk = stop.walkMin === null ? "" : `步行 ${formatWalkMinutes(stop.walkMin)}`;
    const pace =
      stop.catchability === "hurry" ? "要趕" : stop.catchability === "catchable" ? "趕得及" : "";
    return ["上車", walk, pace].filter(Boolean).join(" · ");
  }
  if (stop.role === "alight") {
    return stop.walkMin === null ? "落車" : `落車 · 落車後步行 ${formatWalkMinutes(stop.walkMin)}`;
  }
  if (stop.role === "earlier") {
    return "起點方向";
  }
  if (stop.role === "later") {
    return "之後的車站";
  }
  return "中途站";
}

export function StopTimeline({
  stops,
  selectedId,
  navigateFrom,
  onSelect,
}: {
  stops: readonly TimelineStop[];
  selectedId: string | null;
  navigateFrom: GeoPoint | null;
  onSelect: (stop: TimelineStop) => void;
}) {
  return (
    <ol className="stop-timeline">
      {stops.map((stop, index) => {
        const badge = operatorBadge(stop.operator, stop.route);
        const current = stop.role === "board";
        return (
          <li key={`${stop.id}:${stop.seq}:${index}`} className={current ? "is-current" : undefined}>
            {index < stops.length - 1 ? (
              <span className="stop-rail" style={{ background: badge.background }} aria-hidden="true" />
            ) : null}
            <div className="stop-line">
              <button
                type="button"
                className="stop-node"
                aria-pressed={stop.id === selectedId}
                aria-current={current ? "step" : undefined}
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
              <NavigateLink
                compact
                label="前往"
                destination={stop.location}
                stopName={stop.name}
                origin={navigateFrom}
                onHighlight={() => onSelect(stop)}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
