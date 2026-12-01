import type { BusDirection, GmbRegion, LocalizedText, MtrLineCode } from "@/lib/types";

export interface IndexStop {
  id: string;
  name: LocalizedText;
  lat: number | null;
  lng: number | null;
}

export interface IndexKmbVariant {
  route: string;
  bound: "O" | "I";
  serviceType: number;
  origin: LocalizedText;
  destination: LocalizedText;
  stopIds: string[];
}

export interface IndexCtbVariant {
  route: string;
  direction: BusDirection;
  origin: LocalizedText;
  destination: LocalizedText;
  stopIds: string[];
}

export interface IndexGmbStopRef {
  stopSeq: number;
  stopId: string;
}

export interface IndexGmbDirection {
  routeSeq: number;
  origin: LocalizedText;
  destination: LocalizedText;
  stops: IndexGmbStopRef[];
}

export interface IndexGmbRoute {
  region: GmbRegion;
  routeId: number;
  routeCode: string;
  description: LocalizedText;
  directions: IndexGmbDirection[];
}

export interface IndexMtrStation {
  code: string;
  stationId: string;
  name: LocalizedText;
  lat: number | null;
  lng: number | null;
  lines: MtrLineCode[];
}

export interface IndexMtrSequence {
  line: MtrLineCode;
  direction: "DT" | "UT";
  stations: string[];
}

export interface IndexMtrRideEdge {
  from: string;
  to: string;
  line: MtrLineCode;
  direction: "DT" | "UT";
}

export interface IndexMtrInterchange {
  station: string;
  lines: MtrLineCode[];
}

/**
 * Static index written by `scripts/sync-transit-data.ts`.
 * Realtime ETAs are not stored here.
 */
export interface TransitIndex {
  version: 1;
  generatedAt: string;
  /**
   * The committed Central–Admiralty sample. A file from `npm run sync` omits this.
   * Sample departures are served only for this index.
   */
  source?: "demo";
  /**
   * Public route numbers present in both the KMB/LWB route list and the Citybus list.
   * Shared numbers are treated as jointly operated and merged by `/api/eta`.
   */
  jointRouteNumbers: string[];
  kmb: {
    stops: IndexStop[];
    variants: IndexKmbVariant[];
  };
  ctb: {
    stops: IndexStop[];
    variants: IndexCtbVariant[];
  };
  gmb: {
    stops: IndexStop[];
    routes: IndexGmbRoute[];
  };
  mtr: {
    /** Official lines file. It has no latitude or longitude columns. */
    linesCsv: string;
    /** How station coordinates were joined onto the CSV station codes. */
    coordinateSource: string;
    stations: IndexMtrStation[];
    sequences: IndexMtrSequence[];
    rideEdges: IndexMtrRideEdge[];
    interchanges: IndexMtrInterchange[];
  };
}

export function emptyTransitIndex(generatedAt: string): TransitIndex {
  return {
    version: 1,
    generatedAt,
    jointRouteNumbers: [],
    kmb: { stops: [], variants: [] },
    ctb: { stops: [], variants: [] },
    gmb: { stops: [], routes: [] },
    mtr: {
      linesCsv: "https://opendata.mtr.com.hk/data/mtr_lines_and_stations.csv",
      coordinateSource: "unfilled",
      stations: [],
      sequences: [],
      rideEdges: [],
      interchanges: [],
    },
  };
}
