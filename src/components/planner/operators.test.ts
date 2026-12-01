import assert from "node:assert/strict";
import { test } from "node:test";

import { MTR_LINES, type MtrLineCode, type Operator, type RouteIdentity } from "../../lib/types";

import {
  BADGE_CHARCOAL,
  BADGE_WHITE,
  BUS_RED,
  CITYBUS_YELLOW,
  MINIBUS_GREEN,
  MTR_LINE_COLORS,
  MTR_RED,
  operatorBadge,
  operatorMarkerHtml,
} from "./operators";

function channel(hex: string, index: number): number {
  const value = Number.parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function contrast(foreground: string, background: string): number {
  const luminance = (hex: string) =>
    0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
  const lighter = Math.max(luminance(foreground), luminance(background));
  const darker = Math.min(luminance(foreground), luminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

const BUS: RouteIdentity = {
  operator: "KMB",
  route: "268C",
  direction: "outbound",
  serviceType: 1,
};
const LWB: RouteIdentity = {
  operator: "LWB",
  route: "A33",
  direction: "outbound",
  serviceType: 1,
};
const CTB: RouteIdentity = {
  operator: "CTB",
  route: "1A",
  direction: "outbound",
};
const GMB: RouteIdentity = {
  operator: "GMB",
  region: "HKI",
  routeId: 9001,
  routeCode: "4",
  routeSeq: 1,
};

test("franchised bus, citybus, minibus, and MTR badges use the commuter colours", () => {
  const kmb = operatorBadge("KMB", BUS);
  assert.equal(kmb.label, "九巴");
  assert.equal(kmb.background, BUS_RED);
  assert.equal(kmb.background, "#C8102E");
  assert.equal(kmb.foreground, BADGE_WHITE);
  assert.equal(kmb.icon, "bus");
  assert.equal(kmb.routeText, "268C");

  const lwb = operatorBadge("LWB", LWB);
  assert.equal(lwb.label, "龍運");
  assert.equal(lwb.background, BUS_RED);
  assert.equal(lwb.foreground, BADGE_WHITE);
  assert.equal(lwb.icon, "bus");
  assert.equal(lwb.routeText, "A33");

  const ctb = operatorBadge("CTB", CTB);
  assert.equal(ctb.label, "城巴");
  assert.equal(ctb.background, CITYBUS_YELLOW);
  assert.equal(ctb.background, "#FFD100");
  assert.equal(ctb.foreground, BADGE_CHARCOAL);
  assert.equal(ctb.icon, "bus");
  assert.equal(ctb.routeText, "1A");

  const gmb = operatorBadge("GMB", GMB);
  assert.equal(gmb.label, "小巴");
  assert.equal(gmb.accessibleName, "專線小巴");
  assert.equal(gmb.background, MINIBUS_GREEN);
  assert.equal(gmb.background, "#007A33");
  assert.equal(gmb.foreground, BADGE_WHITE);
  assert.equal(gmb.icon, "minibus");
  assert.equal(gmb.routeText, "4");

  const mtr = operatorBadge("MTR");
  assert.equal(mtr.label, "港鐵");
  assert.equal(mtr.background, MTR_RED);
  assert.equal(mtr.background, "#AC2E44");
  assert.equal(mtr.foreground, BADGE_WHITE);
  assert.equal(mtr.icon, "rail");
  assert.equal(mtr.routeText, "");
});

test("an MTR line badge uses that line colour and the Chinese line name", () => {
  const island: RouteIdentity = { operator: "MTR", line: "ISL", direction: "UP" };
  const badge = operatorBadge("MTR", island);
  assert.equal(badge.background, MTR_LINE_COLORS.ISL.background);
  assert.equal(badge.background, "#0071CE");
  assert.notEqual(badge.background, MTR_RED);
  assert.equal(badge.routeText, "港島線");
  assert.equal(badge.markerText, "ISL");
  assert.match(operatorMarkerHtml(badge, false), /ISL/);
  assert.equal(operatorMarkerHtml(badge, false).includes("港島線"), false);
  assert.equal(badge.accessibleName, "港鐵 港島線");
  assert.equal(badge.icon, "rail");
});

test("every operator and MTR line badge clears 4.5:1", () => {
  const operators: Operator[] = ["KMB", "LWB", "CTB", "GMB", "MTR"];
  for (const operator of operators) {
    const badge = operatorBadge(operator);
    assert.ok(
      contrast(badge.foreground, badge.background) >= 4.5,
      `${operator} ${badge.foreground} on ${badge.background}`,
    );
  }
  for (const line of MTR_LINES) {
    const code = line as MtrLineCode;
    const tone = MTR_LINE_COLORS[code];
    assert.ok(contrast(tone.foreground, tone.background) >= 4.5, `${code} ${tone.foreground} on ${tone.background}`);
  }
});

test("map marker markup pairs the pill with the route number", () => {
  const badge = operatorBadge("KMB", BUS);
  const html = operatorMarkerHtml(badge, true);
  assert.match(html, /九巴/);
  assert.match(html, /268C/);
  assert.match(html, /#C8102E/);
  assert.match(html, /is-selected/);
  assert.match(html, /<svg/);
  const hostile = operatorMarkerHtml({ ...badge, markerText: "<b>" }, false);
  assert.equal(hostile.includes("<b>"), false);
  assert.match(hostile, /&lt;b&gt;/);
});
