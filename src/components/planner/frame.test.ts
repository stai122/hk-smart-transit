import assert from "node:assert/strict";
import { test } from "node:test";

import { framePadding } from "./frame";

test("a short phone map keeps padding around both markers", () => {
  const pad = framePadding(390, 220);
  assert.ok(pad.top >= 28, `top ${pad.top}`);
  assert.ok(pad.bottom >= 32, `bottom ${pad.bottom}`);
  assert.ok(pad.left >= 24, `left ${pad.left}`);
  assert.ok(pad.right >= 24, `right ${pad.right}`);
  assert.ok(pad.top + pad.bottom < 220 - 36);
  assert.ok(pad.left + pad.right < 390 - 36);
});

test("padding shrinks before it consumes a very short map", () => {
  const pad = framePadding(320, 100);
  assert.ok(pad.top + pad.bottom <= 60);
  assert.ok(pad.top > 0);
  assert.ok(pad.bottom > 0);
  assert.ok(pad.left > 0);
  assert.ok(pad.right > 0);
});
