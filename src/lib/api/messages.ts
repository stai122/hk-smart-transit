export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown operator error";
}

/** Shown when neither the synced index nor the committed sample can be read. */
export const INDEX_NOT_READY =
  "Station and stop data is not ready yet. Try again later.";
