/**
 * Persistence seam for Phase 2.
 *
 * The store is planned as SQLite (Drizzle or Prisma) or as local JSON indexes
 * filled by a sync job. Phase 1 does not install a database driver, does not
 * open a file, and does not sync KMB, Citybus, MTR, or green-minibus feeds.
 */
export interface TransitDataStore {
  readonly status: "not-configured";
}

export function getTransitDataStore(): TransitDataStore {
  return { status: "not-configured" };
}
