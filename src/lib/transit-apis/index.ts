/**
 * Operator feeds. KMB and LWB share `kmbLwbClient`.
 * Live methods proxy the official APIs. The sync script uses the same bases.
 */

export { ctbClient, type CtbClient } from "./ctb";
export { gmbClient, type GmbClient } from "./gmb";
export { kmbLwbClient, type KmbLwbClient } from "./kmb";
export { mtrClient, type MtrClient } from "./mtr";
export {
  CTB_API_BASE,
  GMB_API_BASE,
  KMB_API_BASE,
  MTR_LINES_CSV_URL,
  MTR_SCHEDULE_URL,
} from "./endpoints";
