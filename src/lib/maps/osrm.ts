import type { WalkEstimate, WalkTimeProvider, WalkTimeRequest } from "./types";
import { WalkProviderNotConfiguredError } from "./types";

/**
 * Swap-in seam for an OSRM walking route.
 * Phase 1 does not call a router.
 */
export class OsrmWalkTimeProvider implements WalkTimeProvider {
  readonly id = "osrm" as const;

  async estimate(request: WalkTimeRequest): Promise<WalkEstimate> {
    throw new WalkProviderNotConfiguredError(this.id, request);
  }
}
