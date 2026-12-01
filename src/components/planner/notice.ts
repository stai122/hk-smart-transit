import type { PlanApiResponse } from "@/lib/types";

/** True when walking the whole way arrives before the fastest transit journey. */
export function walkBeatsTransit(walkOnlyMin: number, fastestTransitMin: number | null): boolean {
  return fastestTransitMin !== null && Number.isFinite(walkOnlyMin) && walkOnlyMin + 1 < fastestTransitMin;
}

/** One sentence a passenger can read about why the list is ordered this way. */
export function planNotice(plan: Pick<PlanApiResponse, "sample" | "live" | "surface">): string | null {
  if (plan.sample) {
    return "以下是中環至金鐘的樣本時間，用來示範畫面，不是即時班次。";
  }
  if (plan.live && plan.surface === "sample-corridor") {
    return "已按全程時間排列，只保留步行仍趕得及的即時班次。巴士及小巴只查到中環至金鐘一帶的車站；港鐵則用全線即時班次。";
  }
  if (plan.live && plan.surface === "none") {
    return "已按全程時間排列，只保留步行仍趕得及的即時班次。這次是附近港鐵站。巴士及小巴要有全港車站資料，才可一併比較。";
  }
  if (plan.live) {
    return "已按全程時間排列，只保留步行仍趕得及的即時班次。";
  }
  return null;
}
