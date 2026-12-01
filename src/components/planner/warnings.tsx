import { Warning } from "@phosphor-icons/react";

import type { JourneyTag } from "@/lib/types";

export const TAG_LABEL: Record<JourneyTag, string> = {
  "hurry-to-catch": "要趕",
  "gmb-possibly-full": "或滿座",
  "mtr-delay": "延誤",
  "mtr-special-service": "特別班次",
};

export const TAG_NOTE: Record<JourneyTag, string> = {
  "hurry-to-catch": "現在出發。到達車站時，這班車約在兩分鐘內開出。",
  "gmb-possibly-full": "這輛小巴可能在到達你的車站前已經滿座。",
  "mtr-delay": "港鐵顯示這班車延誤。",
  "mtr-special-service": "港鐵這班車提供特別服務。",
};

export function WarningTags({ tags }: { tags: readonly JourneyTag[] }) {
  if (tags.length === 0) {
    return null;
  }
  return (
    <span className="tags">
      {tags.map((tag) => (
        <span key={tag} className={`tag tag-${tag}`}>
          {TAG_LABEL[tag]}
        </span>
      ))}
    </span>
  );
}

export function WarningList({ tags }: { tags: readonly JourneyTag[] }) {
  if (tags.length === 0) {
    return null;
  }
  return (
    <ul className="warnings">
      {tags.map((tag) => (
        <li key={tag} className={`warning warning-${tag}`}>
          <Warning size={20} weight="regular" aria-hidden="true" />
          <span>
            <strong>{TAG_LABEL[tag]}</strong>
            <span>{TAG_NOTE[tag]}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
