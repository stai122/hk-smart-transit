import type { WalkEstimate, WalkTimeProvider, WalkTimeRequest } from "./types";
import { WalkProviderNotConfiguredError } from "./types";

/**
 * Swap-in seam for the Google Maps walking API.
 * Phase 1 does not read an API key and does not make a request.
 */
export class GoogleMapsWalkTimeProvider implements WalkTimeProvider {
  readonly id = "google" as const;

  async estimate(request: WalkTimeRequest): Promise<WalkEstimate> {
    throw new WalkProviderNotConfiguredError(this.id, request);
  }
}
