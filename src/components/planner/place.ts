import type { LocalizedText } from "@/lib/types";

/** Traditional Chinese place name, with English when Chinese is missing. */
export function placeName(text: LocalizedText | null | undefined): string {
  if (!text) {
    return "";
  }
  const tc = text.tc.trim();
  const en = text.en.trim();
  return tc || en;
}
