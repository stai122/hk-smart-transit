import { TRANSIT_USER_AGENT } from "./endpoints";

export class TransitHttpError extends Error {
  readonly status: number;
  readonly url: string;

  constructor(status: number, url: string) {
    super(`HTTP ${status} for ${url}`);
    this.name = "TransitHttpError";
    this.status = status;
    this.url = url;
  }
}

export async function fetchJson<T>(
  url: string,
  timeoutMs = 20_000,
): Promise<T> {
  const response = await fetch(url, {
    headers: {
      accept: "application/json",
      "user-agent": TRANSIT_USER_AGENT,
    },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new TransitHttpError(response.status, url);
  }
  return (await response.json()) as T;
}

export async function fetchText(url: string, timeoutMs = 30_000): Promise<string> {
  const response = await fetch(url, {
    headers: { "user-agent": TRANSIT_USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new TransitHttpError(response.status, url);
  }
  return response.text();
}
