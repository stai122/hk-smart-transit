import { HK_UTC_OFFSET } from "./constants";

const HK_OFFSET_MS = 8 * 60 * 60 * 1000;

/**
 * Format an instant as ISO 8601 in Asia/Hong_Kong.
 * The offset is always +08:00 because Hong Kong does not observe daylight saving.
 */
export function formatHongKongIso(instant: Date): string {
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError("Cannot format an invalid Date in Asia/Hong_Kong");
  }
  const hongKongCivilTime = new Date(instant.getTime() + HK_OFFSET_MS);
  return hongKongCivilTime.toISOString().replace("Z", HK_UTC_OFFSET);
}
