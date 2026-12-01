import {
  MTR_LINE_LABELS,
  type MtrLineCode,
  type Operator,
  type RouteIdentity,
} from "@/lib/types";

/** Text on yellow and other light line colours. */
export const BADGE_CHARCOAL = "#1A1A1A";
export const BADGE_WHITE = "#FFFFFF";

/** KMB and LWB share the franchised-bus red. */
export const BUS_RED = "#C8102E";
export const CITYBUS_YELLOW = "#FFD100";
export const MINIBUS_GREEN = "#007A33";
/** MTR deep red, used when a train has no line colour. */
export const MTR_RED = "#AC2E44";

/**
 * Line colours passengers already know.
 * Light lines keep charcoal text. Kwun Tong green is deepened just enough
 * for white text to clear 4.5:1.
 */
export const MTR_LINE_COLORS: Record<MtrLineCode, { background: string; foreground: string }> = {
  AEL: { background: "#1C7670", foreground: BADGE_WHITE },
  TCL: { background: "#F7943E", foreground: BADGE_CHARCOAL },
  TML: { background: "#9A3B26", foreground: BADGE_WHITE },
  TKL: { background: "#6B208B", foreground: BADGE_WHITE },
  EAL: { background: "#5EB6E4", foreground: BADGE_CHARCOAL },
  SIL: { background: "#B5BD00", foreground: BADGE_CHARCOAL },
  TWL: { background: "#E2231A", foreground: BADGE_WHITE },
  ISL: { background: "#0071CE", foreground: BADGE_WHITE },
  KTL: { background: "#0B7A32", foreground: BADGE_WHITE },
  DRL: { background: "#F550A6", foreground: BADGE_CHARCOAL },
};

export const OPERATOR_COLOR: Record<Operator, string> = {
  KMB: BUS_RED,
  LWB: BUS_RED,
  CTB: CITYBUS_YELLOW,
  MTR: MTR_RED,
  GMB: MINIBUS_GREEN,
};

export const OPERATOR_INK: Record<Operator, string> = {
  KMB: BADGE_WHITE,
  LWB: BADGE_WHITE,
  CTB: BADGE_CHARCOAL,
  MTR: BADGE_WHITE,
  GMB: BADGE_WHITE,
};

/** Short pill text. Green minibuses use 小巴 so the pill stays on one line. */
export const OPERATOR_LABEL: Record<Operator, string> = {
  KMB: "九巴",
  LWB: "龍運",
  CTB: "城巴",
  MTR: "港鐵",
  GMB: "小巴",
};

export const OPERATOR_LABEL_LONG: Record<Operator, string> = {
  KMB: "九巴",
  LWB: "龍運",
  CTB: "城巴",
  MTR: "港鐵",
  GMB: "專線小巴",
};

export type OperatorIcon = "bus" | "minibus" | "rail";

export interface OperatorBadgeModel {
  operator: Operator;
  label: string;
  accessibleName: string;
  background: string;
  foreground: string;
  icon: OperatorIcon;
  /** Route number, or the MTR line name, painted beside the pill. */
  routeText: string;
  /** Shorter text for a map pin. MTR uses the line code. */
  markerText: string;
}

export function routeNumber(route: RouteIdentity): string {
  switch (route.operator) {
    case "GMB":
      return route.routeCode;
    case "MTR":
      return route.line;
    default:
      return route.route;
  }
}

export function operatorBadge(operator: Operator, route?: RouteIdentity | null): OperatorBadgeModel {
  if (operator === "MTR") {
    const line = route?.operator === "MTR" ? route.line : null;
    const tone = line ? MTR_LINE_COLORS[line] : { background: MTR_RED, foreground: BADGE_WHITE };
    const lineName = line ? MTR_LINE_LABELS[line].tc : "";
    return {
      operator,
      label: OPERATOR_LABEL.MTR,
      accessibleName: lineName ? `${OPERATOR_LABEL_LONG.MTR} ${lineName}` : OPERATOR_LABEL_LONG.MTR,
      background: tone.background,
      foreground: tone.foreground,
      icon: "rail",
      routeText: lineName,
      markerText: line ?? "",
    };
  }
  const icon: OperatorIcon = operator === "GMB" ? "minibus" : "bus";
  const matched = route && route.operator === operator ? routeNumber(route) : "";
  return {
    operator,
    label: OPERATOR_LABEL[operator],
    accessibleName: OPERATOR_LABEL_LONG[operator],
    background: OPERATOR_COLOR[operator],
    foreground: OPERATOR_INK[operator],
    icon,
    routeText: matched,
    markerText: matched,
  };
}

export function serviceName(route: RouteIdentity): string {
  const badge = operatorBadge(route.operator, route);
  return badge.routeText ? `${badge.label} ${badge.routeText}` : badge.label;
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

const MARKER_ICON: Record<OperatorIcon, string> = {
  bus: '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M6 3h12a2 2 0 0 1 2 2v11H4V5a2 2 0 0 1 2-2Zm0 14h2.1a2.5 2.5 0 0 0 4.9 0h2a2.5 2.5 0 0 0 4.9 0H20v1a1 1 0 0 1-1 1h-1v-1H6v1H5a1 1 0 0 1-1-1v-1Zm2.5 0a1 1 0 1 1 0 2 1 1 0 0 1 0-2Zm9 0a1 1 0 1 1 0 2 1 1 0 0 1 0-2ZM6 6v5h12V6H6Z"/></svg>',
  minibus: '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M3 7.5A2.5 2.5 0 0 1 5.5 5h9.2a2 2 0 0 1 1.6.8l3.3 4.4a2 2 0 0 1 .4 1.2V17a1 1 0 0 1-1 1h-1.1a2.5 2.5 0 0 1-4.8 0H9.9a2.5 2.5 0 0 1-4.8 0H4a1 1 0 0 1-1-1V7.5ZM7.5 17a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm8 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2ZM5 7v5h8V7H5Zm10 0v5h2.2l-2-2.7A1 1 0 0 0 14.4 7H15Z"/></svg>',
  rail: '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M7 3h10a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm0 2a1 1 0 0 0-1 1v5h12V6a1 1 0 0 0-1-1H7Zm5 10.2 1.6 3.3H16l-1.2-2.5H9.2L8 18.5h2.4L11.9 15.2ZM8.2 16h7.6a1 1 0 0 0 1-1v-.2H7.2V15a1 1 0 0 0 1 1Z"/></svg>',
};

/** Leaflet div-icon markup. Text is escaped. Colour comes from the badge model. */
export function operatorMarkerHtml(badge: OperatorBadgeModel, selected: boolean): string {
  const route = badge.markerText
    ? `<span class="op-pin-route">${escapeHtml(badge.markerText)}</span>`
    : "";
  return `<span class="op-pin-body${selected ? " is-selected" : ""}" style="background:${badge.background};color:${badge.foreground}"><span class="op-pin-icon">${MARKER_ICON[badge.icon]}</span><span class="op-pin-label">${escapeHtml(badge.label)}</span>${route}</span>`;
}
