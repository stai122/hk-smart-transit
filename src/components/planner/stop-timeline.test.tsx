import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";

import type { TimelineStop } from "./stop-timeline";
import { StopTimeline } from "./stop-timeline";

const VIA: TimelineStop = {
  id: "KMB:A9069A17B1474D76",
  seq: 2,
  name: "皇后像廣場",
  location: { lat: 22.280854, lng: 114.159427 },
  operator: "KMB",
  route: { operator: "KMB", route: "12", direction: "outbound", serviceType: 1 },
  role: "via",
  walkMin: null,
  catchability: null,
};

const BOARD: TimelineStop = {
  ...VIA,
  id: "KMB:K-CEN",
  seq: 1,
  name: "中環（交易廣場）",
  location: { lat: 22.2849, lng: 114.1581 },
  role: "board",
  walkMin: 1,
  catchability: "hurry",
};

function markup(origin: { lat: number; lng: number } | null): string {
  return renderToStaticMarkup(
    createElement(StopTimeline, {
      stops: [BOARD, VIA],
      selectedId: VIA.id,
      navigateFrom: origin,
      onSelect: () => undefined,
    }),
  );
}

function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"]+)"/g)].map((match) => (match[1] ?? "").replace(/&amp;/g, "&"));
}

test("each stop renders a clickable walking anchor, including an intermediate stop", () => {
  const live = { lat: 22.28491, lng: 114.15812 };
  const html = markup(live);
  const links = hrefs(html);
  assert.equal(links.length, 2);
  assert.match(html, /前往/);
  assert.equal(html.includes("window.open"), false);
  assert.equal([...html.matchAll(/<a /g)].length, 2);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener noreferrer"/);

  const via = links.find((href) => href.includes("22.280854,114.159427"));
  assert.ok(via);
  const parsed = new URL(via);
  assert.equal(parsed.searchParams.get("destination"), "22.280854,114.159427");
  assert.equal(parsed.searchParams.get("origin"), "22.284910,114.158120");
  assert.equal(parsed.searchParams.get("travelmode"), "walking");

  const device = markup(null);
  const withoutOrigin = hrefs(device).find((href) => href.includes("22.280854,114.159427"));
  assert.ok(withoutOrigin);
  assert.equal(new URL(withoutOrigin).searchParams.get("origin"), null);
  assert.equal(new URL(withoutOrigin).searchParams.get("destination"), "22.280854,114.159427");
});
