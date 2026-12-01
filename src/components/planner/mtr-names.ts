import network from "@/lib/data/mtr-network.json";

const names = new Map<string, string>();
for (const station of network.stations) {
  if (station.code && station.name.tc) {
    names.set(station.code, station.name.tc);
  }
}

/** Traditional Chinese name for an MTR station code. Unknown codes stay as given. */
export function mtrStationLabel(code: string): string {
  return names.get(code) ?? code;
}
