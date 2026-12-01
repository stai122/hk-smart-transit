import { Warning } from "@phosphor-icons/react";

import type { JourneyTag } from "@/lib/types";

export const TAG_LABEL: Record<JourneyTag, string> = {
  "hurry-to-catch": "Hurry",
  "gmb-possibly-full": "May be full",
  "mtr-delay": "Delayed",
  "mtr-special-service": "Special service",
};

export const TAG_NOTE: Record<JourneyTag, string> = {
  "hurry-to-catch": "Leave now. This is due within 2 minutes of when you reach the stop.",
  "gmb-possibly-full": "This green minibus may be full before it reaches your stop.",
  "mtr-delay": "MTR marks this train delayed.",
  "mtr-special-service": "MTR is running a special service on this train.",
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
