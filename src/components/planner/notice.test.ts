import assert from "node:assert/strict";
import { test } from "node:test";

import { planNotice, walkBeatsTransit } from "./notice";

test("the ranking note stays in plain language", () => {
  assert.match(planNotice({ sample: true, live: false, surface: "sample-corridor" }) ?? "", /樣本時間/);
  assert.match(planNotice({ sample: false, live: true, surface: "none" }) ?? "", /港鐵/);
  assert.equal(planNotice({ sample: false, live: true, surface: "none" })?.includes("npm"), false);
  assert.match(planNotice({ sample: false, live: true, surface: "full" }) ?? "", /全程時間/);
  assert.equal(walkBeatsTransit(18, 240), true);
  assert.equal(walkBeatsTransit(12, 8), false);
});
