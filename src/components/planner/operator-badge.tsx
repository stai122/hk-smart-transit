"use client";

import { Bus, Train, Van } from "@phosphor-icons/react";

import type { Operator, RouteIdentity } from "@/lib/types";

import { operatorBadge, type OperatorIcon } from "./operators";

function Mark({ icon }: { icon: OperatorIcon }) {
  const props = { size: 14, weight: "fill" as const, "aria-hidden": true };
  if (icon === "rail") {
    return <Train {...props} />;
  }
  if (icon === "minibus") {
    return <Van {...props} />;
  }
  return <Bus {...props} />;
}

export function OperatorBadge({
  operator,
  route,
}: {
  operator: Operator;
  route?: RouteIdentity | null;
}) {
  const badge = operatorBadge(operator, route);
  const light = badge.foreground === "#1A1A1A";
  return (
    <span
      className={light ? "op-badge op-badge-light" : "op-badge"}
      style={{ background: badge.background, color: badge.foreground }}
      aria-label={badge.accessibleName}
    >
      <Mark icon={badge.icon} />
      <span aria-hidden="true">{badge.label}</span>
    </span>
  );
}
