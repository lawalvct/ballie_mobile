import { clampDragPoint, getDragBounds } from './draggable-actions';

describe('draggable accounting actions', () => {
  it('positions the action group inside the page and below the safe-area top', () => {
    expect(getDragBounds(
      { width: 360, height: 700 },
      { width: 140, height: 119 },
      24,
    )).toEqual({ minX: 16, maxX: 204, minY: 40, maxY: 565 });
  });

  it('clamps a dragged point to the visible bounds', () => {
    const bounds = { minX: 16, maxX: 204, minY: 40, maxY: 565 };

    expect(clampDragPoint({ x: -50, y: 900 }, bounds)).toEqual({ x: 16, y: 565 });
    expect(clampDragPoint({ x: 120, y: 300 }, bounds)).toEqual({ x: 120, y: 300 });
  });

  it('keeps valid bounds on a very small page', () => {
    const bounds = getDragBounds(
      { width: 120, height: 100 },
      { width: 140, height: 119 },
      24,
    );

    expect(bounds).toEqual({ minX: 16, maxX: 16, minY: 16, maxY: 16 });
  });
});
