"use client";

import type { Operator, RouteIdentity } from "@/lib/types";

import { formatWalkMinutes } from "@/lib/maps/navigate";

import { OperatorBadge } from "./operator-badge";
import { operatorBadge } from "./operators";

export interface EtaWarning {
  label: string;
  tone: "hurry" | "full" | "delay" | "none";
}

interface EtaRowProps {
  operator: Operator;
  route?: RouteIdentity | null;
  destination: string;
  stopName?: string;
  etaMin: number | null;
  /** Sample pages say 樣本. Live pages say 實時. Hidden when there is no ETA. */
  signal?: "live" | "sample" | null;
  warning?: EtaWarning | null;
  pressed?: boolean;
  /** `inline` sits in a stop group. `card` is a standalone row. */
  density?: "card" | "inline";
  /** Replaces the single-minute label when one route has several ETAs. */
  etaText?: string | null;
  onSelect?: () => void;
}

export function EtaRow({
  operator,
  route,
  destination,
  stopName,
  etaMin,
  signal = null,
  warning = null,
  pressed = false,
  density = "card",
  etaText = null,
  onSelect,
}: EtaRowProps) {
  const badge = operatorBadge(operator, route);
  const minutes = etaText ?? (etaMin === null ? null : formatWalkMinutes(etaMin));
  const signalLabel = signal === "live" ? "實時" : signal === "sample" ? "樣本" : null;
  const body = (
    <>
      <span className="eta-id">
        <OperatorBadge operator={operator} route={route} />
        {badge.routeText ? <span className="eta-route">{badge.routeText}</span> : null}
      </span>
      <span className="eta-mid">
        <span className="eta-dest">往 {destination || "目的地"}</span>
        {density === "card" && stopName ? <span className="eta-stop">{stopName}</span> : null}
      </span>
      <span className="eta-end">
        {minutes ? <span className="eta-min">{minutes}</span> : null}
        {signalLabel && minutes ? (
          <span className="live-signal">
            <span className={`live-dot${signal === "sample" ? " live-dot-sample" : ""}`} aria-hidden="true" />
            {signalLabel}
          </span>
        ) : null}
        {warning ? <span className={`tag tag-${warning.tone}`}>{warning.label}</span> : null}
        {!minutes && !warning ? <span className="tag tag-none">暫無到站</span> : null}
      </span>
    </>
  );
  const className = density === "inline" ? "eta-row eta-inline" : "eta-row";
  if (onSelect) {
    return (
      <button type="button" className={className} aria-pressed={pressed} onClick={onSelect}>
        {body}
      </button>
    );
  }
  return <div className={`${className} eta-row-static`}>{body}</div>;
}

export function etaWarningFromTags(tags: readonly string[]): EtaWarning | null {
  if (tags.includes("mtr-delay") || tags.includes("mtr-special-service")) {
    return { label: tags.includes("mtr-delay") ? "延誤" : "特別班次", tone: "delay" };
  }
  if (tags.includes("gmb-possibly-full")) {
    return { label: "或滿座", tone: "full" };
  }
  if (tags.includes("hurry-to-catch")) {
    return { label: "要趕", tone: "hurry" };
  }
  return null;
}
