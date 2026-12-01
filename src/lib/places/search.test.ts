import assert from "node:assert/strict";
import { test } from "node:test";

import { rankPlaces } from "./search";

test("place search prefers the named place and drops defibrillators", () => {
  const hits = rankPlaces("金鐘", [
    {
      nameZH: "自動心臟除顫器 - 金鐘站",
      addressZH: "金鐘站",
      districtZH: "中西區",
      x: 834998,
      y: 815616,
    },
    {
      nameZH: "金鐘站",
      addressZH: "金鐘",
      districtZH: "中西區",
      x: 835000,
      y: 815600,
    },
    {
      nameZH: "金鐘廊",
      addressZH: "金鐘道",
      districtZH: "中西區",
      x: 834990,
      y: 815590,
    },
  ]);
  assert.equal(hits[0]?.name, "金鐘站");
  assert.equal(hits.some((hit) => hit.name.includes("除顫器")), false);
  assert.ok(Math.abs((hits[0]?.lat ?? 0) - 22.279) < 0.01);
  assert.equal(rankPlaces("  ", [{ nameZH: "金鐘站", x: 1, y: 1 }]).length, 0);
});
