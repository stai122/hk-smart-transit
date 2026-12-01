/** Passenger-facing times are always expressed in Hong Kong time. */
export const HK_TIMEZONE = "Asia/Hong_Kong" as const;

export type HongKongTimezone = typeof HK_TIMEZONE;

/**
 * Minutes to walk into an MTR station, pass the gate, and reach the platform.
 * Added on top of the street walk when the boarding point is heavy rail.
 */
export const MTR_ENTRY_BUFFER_MIN = 3;

/**
 * Minutes added to a surface walk to cover a signalised crossing.
 * Bus and green-minibus walks include this. MTR walks include it as well,
 * plus {@link MTR_ENTRY_BUFFER_MIN}, because the crossing and the station
 * entry are different delays.
 */
export const TRAFFIC_LIGHT_BUFFER_MIN = 1;

/**
 * A boarding is "hurry to catch" when the realtime ETA is at or after the
 * passenger's arrival and no more than this many minutes later.
 */
export const HURRY_TO_CATCH_SLACK_MIN = 2;

/** The MTR next-train feed exposes at most four upcoming trains per direction. */
export const MTR_MAX_UPCOMING_TRAINS = 4;

/** Hong Kong does not observe daylight saving; the civil offset is fixed. */
export const HK_UTC_OFFSET = "+08:00" as const;
