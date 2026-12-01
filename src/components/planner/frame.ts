export interface FramePadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Pixel inset for fitting origin and destination.
 * Circle markers are clipped when their centre sits on the map edge, and the
 * zoom control plus the attribution occupy the corners. On a short phone the
 * inset stays large enough for the marker, then shrinks so the two points
 * still have room between them.
 */
export function framePadding(width: number, height: number): FramePadding {
  const safeWidth = Math.max(0, width);
  const safeHeight = Math.max(0, height);
  let top = Math.round(Math.min(56, Math.max(32, safeHeight * 0.16)));
  let bottom = Math.round(Math.min(72, Math.max(36, safeHeight * 0.2)));
  let side = Math.round(Math.min(48, Math.max(28, safeWidth * 0.08)));
  const budgetY = Math.max(0, safeHeight - 40);
  const budgetX = Math.max(0, safeWidth - 40);
  if (top + bottom > budgetY && top + bottom > 0) {
    const scale = budgetY / (top + bottom);
    top = Math.floor(top * scale);
    bottom = Math.floor(bottom * scale);
  }
  if (side * 2 > budgetX) {
    side = Math.floor(budgetX / 2);
  }
  return { top, right: side, bottom, left: side };
}
