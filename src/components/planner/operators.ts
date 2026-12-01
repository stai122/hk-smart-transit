import type { Operator, RouteIdentity } from "@/lib/types";

/** Functional colors so stops can be told apart. Always pair them with the operator name. */
export const OPERATOR_COLOR: Record<Operator, string> = {
  KMB: "#B42318",
  LWB: "#B54708",
  CTB: "#A15C07",
  MTR: "#1D4ED8",
  GMB: "#047857",
};

export const OPERATOR_LABEL: Record<Operator, string> = {
  KMB: "KMB",
  LWB: "LWB",
  CTB: "Citybus",
  MTR: "MTR",
  GMB: "Minibus",
};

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
