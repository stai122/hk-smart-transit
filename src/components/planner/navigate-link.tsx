"use client";

import { NavigationArrow } from "@phosphor-icons/react";

import type { GeoPoint } from "@/lib/types";
import { googleMapsWalkingUrl } from "@/lib/maps/navigate";

export function NavigateLink({
  destination,
  stopName,
  origin = null,
  onHighlight,
}: {
  destination: GeoPoint;
  stopName: string;
  /** Live passenger coordinates. Omitted from the link when unknown. */
  origin?: GeoPoint | null;
  onHighlight?: () => void;
}) {
  return (
    <a
      className="navigate"
      href={googleMapsWalkingUrl(destination, origin)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={stopName ? `導航至此站：${stopName}` : "導航至此站"}
      onClick={onHighlight}
    >
      <NavigationArrow size={18} weight="bold" aria-hidden="true" />
      導航至此站
    </a>
  );
}
