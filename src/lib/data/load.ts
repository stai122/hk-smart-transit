import { readFileSync } from "node:fs";
import path from "node:path";

import { buildCatalog, type TransitCatalog } from "./catalog";
import type { TransitIndex } from "./types";

const DEFAULT_DIR = path.join(process.cwd(), "data", "transit");

let cached: { path: string; mtimeKey: string; catalog: TransitCatalog } | null =
  null;

export function transitIndexPath(): string {
  return process.env.TRANSIT_INDEX_PATH ?? path.join(DEFAULT_DIR, "index.json");
}

export function demoIndexPath(): string {
  return path.join(DEFAULT_DIR, "demo-index.json");
}

export function readTransitIndex(filePath = transitIndexPath()): TransitIndex | null {
  try {
    const text = readFileSync(/* turbopackIgnore: true */ filePath, "utf8");
    const parsed = JSON.parse(text) as TransitIndex;
    if (parsed.version !== 1) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function loadCached(filePath: string): TransitCatalog | null {
  try {
    const statKey = readFileSync(/* turbopackIgnore: true */ filePath).byteLength.toString();
    if (cached && cached.path === filePath && cached.mtimeKey === statKey) {
      return cached.catalog;
    }
    const index = readTransitIndex(filePath);
    if (!index) {
      return null;
    }
    const catalog = buildCatalog(index);
    cached = { path: filePath, mtimeKey: statKey, catalog };
    return catalog;
  } catch {
    return null;
  }
}

/**
 * Load the synced index when it exists. Otherwise use the committed
 * Central–Admiralty sample so the map can still show stops and a plan.
 */
export function loadTransitCatalog(): TransitCatalog | null {
  return loadCached(transitIndexPath()) ?? loadCached(demoIndexPath());
}
