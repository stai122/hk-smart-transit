import { MTR_MAX_UPCOMING_TRAINS } from "./constants";
import type { MtrDirection, MtrLineCode, MtrServiceStatus } from "./operators";

/** One upcoming MTR train after the raw feed has been parsed. Sequence is 1 through 4. */
export interface MtrTrainEta {
  seq: 1 | 2 | 3 | 4;
  /** Destination station code. Required on EAL and TKL, where the line forks. */
  dest: string;
  plat: string;
  /** Time to next train, in minutes, as published (`ttnt`). */
  ttnt: number;
  time: string;
  valid: boolean;
}

/** Zero to four upcoming trains. The feed does not provide a fifth. */
export type MtrUpcomingTrains =
  | readonly []
  | readonly [MtrTrainEta]
  | readonly [MtrTrainEta, MtrTrainEta]
  | readonly [MtrTrainEta, MtrTrainEta, MtrTrainEta]
  | readonly [MtrTrainEta, MtrTrainEta, MtrTrainEta, MtrTrainEta];

export interface MtrDirectionBoard {
  direction: MtrDirection;
  trains: MtrUpcomingTrains;
}

/**
 * Unified next-train board for one station.
 * `isDelay` comes from the feed's top-level `isdelay` flag, not from each train.
 * `serviceStatus` 0 means a special service or exception message rather than a normal board.
 */
export interface MtrStationBoard {
  line: MtrLineCode;
  station: string;
  serviceStatus: MtrServiceStatus;
  isDelay: boolean;
  message: string;
  currTime: string;
  sysTime: string;
  directions: readonly MtrDirectionBoard[];
}

export function asMtrUpcomingTrains(
  trains: readonly MtrTrainEta[],
): MtrUpcomingTrains {
  if (trains.length > MTR_MAX_UPCOMING_TRAINS) {
    throw new RangeError(
      `MTR next-train boards carry at most ${MTR_MAX_UPCOMING_TRAINS} trains per direction`,
    );
  }
  return trains as MtrUpcomingTrains;
}
