export const OPERATORS = ["KMB", "LWB", "CTB", "MTR", "GMB"] as const;

/** Franchised bus, green minibus, and heavy rail operators this app unifies. */
export type Operator = (typeof OPERATORS)[number];

/** KMB bound/dir and Citybus dir: O outbound, I inbound. */
export type BusDirection = "outbound" | "inbound";

/** MTR next-train direction. UP and DOWN are line-specific, not compass points. */
export type MtrDirection = "UP" | "DOWN";

/**
 * Heavy-rail lines on the MTR next-train feed.
 * Light rail is out of scope. West Rail and Ma On Shan are part of TML.
 */
export const MTR_LINES = [
  "AEL",
  "TCL",
  "TML",
  "TKL",
  "EAL",
  "SIL",
  "TWL",
  "ISL",
  "KTL",
  "DRL",
] as const;

export type MtrLineCode = (typeof MTR_LINES)[number];

export interface LocalizedText {
  en: string;
  tc: string;
  sc: string;
}

export const MTR_LINE_LABELS: Record<MtrLineCode, LocalizedText> = {
  AEL: { en: "Airport Express", tc: "機場快線", sc: "机场快线" },
  TCL: { en: "Tung Chung Line", tc: "東涌線", sc: "东涌线" },
  TML: { en: "Tuen Ma Line", tc: "屯馬線", sc: "屯马线" },
  TKL: { en: "Tseung Kwan O Line", tc: "將軍澳線", sc: "将军澳线" },
  EAL: { en: "East Rail Line", tc: "東鐵線", sc: "东铁线" },
  SIL: { en: "South Island Line", tc: "南港島線", sc: "南港岛线" },
  TWL: { en: "Tsuen Wan Line", tc: "荃灣線", sc: "荃湾线" },
  ISL: { en: "Island Line", tc: "港島線", sc: "港岛线" },
  KTL: { en: "Kwun Tong Line", tc: "觀塘線", sc: "观塘线" },
  DRL: { en: "Disneyland Resort Line", tc: "迪士尼線", sc: "迪士尼线" },
};

/**
 * Lines whose `dest` station code forks. A train's destination is not implied
 * by the line alone. Other lines also short-turn, so `dest` stays an open
 * station code everywhere.
 *
 * EAL: LOW Lo Wu, LMC Lok Ma Chau (trains also short-turn, for example at SHS).
 * TKL: POA Po Lam, LHP LOHAS Park.
 */
export const MTR_FORK_TERMINALS = {
  EAL: ["LOW", "LMC"],
  TKL: ["POA", "LHP"],
} as const;

/** 1 = normal next-train feed. 0 = special service or exception message. */
export type MtrServiceStatus = 0 | 1;

export const GMB_REGIONS = ["HKI", "KLN", "NT"] as const;

/** Green minibus operating region. Route numbers repeat across regions. */
export type GmbRegion = (typeof GMB_REGIONS)[number];

export interface KmbRouteIdentity {
  operator: "KMB" | "LWB";
  /** Public route number, for example "1A" or "A33". */
  route: string;
  direction: BusDirection;
  /** KMB/LWB service type. Required to tell special departures apart. */
  serviceType: number;
}

export interface CtbRouteIdentity {
  operator: "CTB";
  route: string;
  direction: BusDirection;
}

/**
 * Green minibus identity.
 * `routeCode` is the number painted on the vehicle and collides across regions
 * (HKI 1 and KLN 1 are different routes). `routeId` is the feed's stable id.
 * Callers must keep `region` on every lookup. Never key a route by `routeCode` alone.
 */
export interface GmbRouteIdentity {
  operator: "GMB";
  region: GmbRegion;
  routeId: number;
  routeCode: string;
  /** Direction sequence published with the route (1 is the primary direction). */
  routeSeq: number;
}

export interface MtrRouteIdentity {
  operator: "MTR";
  line: MtrLineCode;
  direction: MtrDirection;
}

export type RouteIdentity =
  | KmbRouteIdentity
  | CtbRouteIdentity
  | GmbRouteIdentity
  | MtrRouteIdentity;

/**
 * A public route number shared by more than one franchised operator
 * (typical cross-harbour KMB + CTB corridors). Each operator still has its
 * own stop ids and ETA feed. A journey leg always names one {@link RouteIdentity}.
 */
export interface MultiOperatorRouteNumber {
  routeNumber: string;
  direction: BusDirection;
  operators: readonly ("KMB" | "LWB" | "CTB")[];
}

export function kmbBoundToDirection(bound: "O" | "I"): BusDirection {
  return bound === "O" ? "outbound" : "inbound";
}

export function directionToKmbBound(direction: BusDirection): "O" | "I" {
  return direction === "outbound" ? "O" : "I";
}

/** Stable key. GMB uses region + route id + direction, never the public number alone. */
export function routeIdentityKey(identity: RouteIdentity): string {
  switch (identity.operator) {
    case "KMB":
    case "LWB":
      return `${identity.operator}:${identity.route}:${identity.direction}:${identity.serviceType}`;
    case "CTB":
      return `CTB:${identity.route}:${identity.direction}`;
    case "GMB":
      return `GMB:${identity.region}:${identity.routeId}:${identity.routeSeq}`;
    case "MTR":
      return `MTR:${identity.line}:${identity.direction}`;
  }
}
