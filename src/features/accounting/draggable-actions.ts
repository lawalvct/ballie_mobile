export type DragPoint = { x: number; y: number };
export type DragSize = { width: number; height: number };
export type DragBounds = { minX: number; maxX: number; minY: number; maxY: number };

export function getDragBounds(
  container: DragSize,
  content: DragSize,
  topInset: number,
  gutter = 16,
): DragBounds {
  const minX = gutter;
  const maxX = Math.max(minX, container.width - content.width - gutter);
  const maxY = Math.max(gutter, container.height - content.height - gutter);
  const minY = Math.min(maxY, Math.max(gutter, topInset + gutter));

  return { minX, maxX, minY, maxY };
}

export function clampDragPoint(point: DragPoint, bounds: DragBounds): DragPoint {
  return {
    x: Math.min(bounds.maxX, Math.max(bounds.minX, point.x)),
    y: Math.min(bounds.maxY, Math.max(bounds.minY, point.y)),
  };
}
