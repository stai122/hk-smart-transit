import { buildCatalog, type TransitCatalog } from "./catalog";
import type { IndexMtrStation, TransitIndex } from "./types";
import network from "./mtr-network.json";

interface NetworkFile {
  linesCsv: string;
  coordinateSource: string;
  stations: IndexMtrStation[];
  sequences: TransitIndex["mtr"]["sequences"];
  rideEdges: TransitIndex["mtr"]["rideEdges"];
  interchanges: TransitIndex["mtr"]["interchanges"];
}

const file = network as NetworkFile;

let cached: TransitCatalog | null = null;

/** Heavy-rail topology and public station positions. Not a bus stop index. */
export function mtrNetworkSection(): TransitIndex["mtr"] {
  return {
    linesCsv: file.linesCsv,
    coordinateSource: file.coordinateSource,
    stations: file.stations,
    sequences: file.sequences,
    rideEdges: file.rideEdges,
    interchanges: file.interchanges,
  };
}

export function mtrNetworkCatalog(generatedAt = "mtr-network"): TransitCatalog {
  if (cached && cached.index.generatedAt === generatedAt) {
    return cached;
  }
  const catalog = buildCatalog({
    version: 1,
    generatedAt,
    jointRouteNumbers: [],
    kmb: { stops: [], variants: [] },
    ctb: { stops: [], variants: [] },
    gmb: { stops: [], routes: [] },
    mtr: mtrNetworkSection(),
  });
  cached = catalog;
  return catalog;
}

/** Same surface stops, with heavy rail removed so it is not planned twice. */
export function surfaceCatalog(catalog: TransitCatalog): TransitCatalog {
  return buildCatalog({
    ...catalog.index,
    mtr: {
      ...catalog.index.mtr,
      stations: [],
      sequences: [],
      rideEdges: [],
      interchanges: [],
    },
  });
}
