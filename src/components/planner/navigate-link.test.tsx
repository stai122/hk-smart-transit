import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";

import { googleMapsWalkingUrl } from "@/lib/maps/navigate";

import { NavigateLink } from "./navigate-link";

const STOP = { lat: 22.281944, lng: 114.158178 };
const STOP_NAME = "中環（交易廣場）";
const LIVE = { lat: 22.28491, lng: 114.15812 };

function link(origin: { lat: number; lng: number } | null): string {
  return renderToStaticMarkup(
    createElement(NavigateLink, {
      destination: STOP,
      stopName: STOP_NAME,
      origin,
    }),
  );
}

function hrefOf(html: string): string {
  const raw = /href="([^"]+)"/.exec(html)?.[1] ?? "";
  return raw.replace(/&amp;/g, "&");
}

test("the selected stop card renders a clickable Google Maps walking link", () => {
  const withOrigin = link(LIVE);
  const expected = googleMapsWalkingUrl(STOP, LIVE);
  assert.equal(hrefOf(withOrigin), expected);
  assert.match(withOrigin, /target="_blank"/);
  assert.match(withOrigin, /rel="noopener noreferrer"/);
  assert.match(withOrigin, /導航至此站/);
  assert.equal(withOrigin.includes("window.open"), false);
  assert.match(withOrigin, /^<a /);
  const parsed = new URL(hrefOf(withOrigin));
  assert.equal(parsed.searchParams.get("destination"), "22.281944,114.158178");
  assert.equal(parsed.searchParams.get("origin"), "22.284910,114.158120");
  assert.equal(parsed.searchParams.get("travelmode"), "walking");

  const deviceGps = link(null);
  assert.equal(hrefOf(deviceGps), googleMapsWalkingUrl(STOP));
  assert.equal(new URL(hrefOf(deviceGps)).searchParams.get("origin"), null);
  assert.match(deviceGps, /中環（交易廣場）/);
});
