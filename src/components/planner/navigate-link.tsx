"use client";

import { NavigationArrow } from "@phosphor-icons/react";

import type { GeoPoint } from "@/lib/types";
import { googleMapsWalkingUrl } from "@/lib/maps/navigate";

export function NavigateLink({
  destination,
  stopName,
  origin = null,
  label = "導航至此站",
  compact = false,
  onHighlight,
}: {
  destination: GeoPoint;
  stopName: string;
  /** Live passenger coordinates. Omitted from the link when unknown. */
  origin?: GeoPoint | null;
  /** Visible Traditional Chinese action. The accessible name includes the stop. */
  label?: string;
  /** A short control that sits beside one stop instead of spanning the sheet. */
  compact?: boolean;
  onHighlight?: () => void;
}) {
  return (
    <a
      className={compact ? "navigate navigate-compact" : "navigate"}
      href={googleMapsWalkingUrl(destination, origin)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={stopName ? `${label}：${stopName}` : label}
      onClick={onHighlight}
    >
      <NavigationArrow size={compact ? 16 : 18} weight="bold" aria-hidden="true" />
      {label}
    </a>
  );
}
