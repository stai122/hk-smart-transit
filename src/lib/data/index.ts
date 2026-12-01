/**
 * Static transit index filled by `scripts/sync-transit-data.ts`.
 * The file is local JSON, not a database. Realtime ETAs are fetched live.
 */

export { buildCatalog } from "./catalog";
export type {
  CtbStopRoute,
  GmbStopVisit,
  KmbStopVisit,
  TransitCatalog,
} from "./catalog";
export { demoIndexPath, loadTransitCatalog, readTransitIndex, transitIndexPath } from "./load";
export { mtrNetworkCatalog, mtrNetworkSection, surfaceCatalog } from "./mtr-network";
export { emptyTransitIndex } from "./types";
export type {
  IndexCtbVariant,
  IndexGmbDirection,
  IndexGmbRoute,
  IndexGmbStopRef,
  IndexKmbVariant,
  IndexMtrInterchange,
  IndexMtrRideEdge,
  IndexMtrSequence,
  IndexMtrStation,
  IndexStop,
  TransitIndex,
} from "./types";
