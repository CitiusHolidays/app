import { RUBBER_BAND, rubberBand } from '@/lib/dismiss-pan';

import { ANDROID_EDGE_CLEAR, cropShare, dragCorner, fitRect, grabAt, MIN_FRAME, moveFrame, pinchFrame, pixelCrop, settleRect, stageGutter, touchesEdge } from './crop-frame';

/** A 300 × 400 photo drawn at (20, 40). */
const bounds = { height: 400, width: 300, x: 20, y: 40 };
const frame = { height: 200, width: 150, x: 80, y: 120 };

describe('the crop frame', () => {
  it('draws the photo whole and centred in the stage', () => {
    const drawn = fitRect(3000, 4000, 300, 480);
    expect(drawn).toEqual({ height: 400, width: 300, x: 0, y: 40 });
    // Wider than the stage allows: it fits the width and centres vertically.
    expect(fitRect(4000, 3000, 300, 480)).toEqual({ height: 225, width: 300, x: 0, y: 127.5 });
    expect(fitRect(0, 4000, 340, 480)).toEqual({ height: 0, width: 0, x: 0, y: 0 });
  });

  it('takes the nearest corner within reach, else the frame when the touch is inside it', () => {
    expect(grabAt(82, 118, frame, bounds)).toBe('topLeft');
    expect(grabAt(228, 318, frame, bounds)).toBe('bottomRight');
    expect(grabAt(150, 220, frame, bounds)).toBe('frame');
    expect(grabAt(5, 5, frame, bounds)).toBe('none');
  });

  it('takes the nearest corner, not the frame, while the frame still covers the whole photo', () => {
    // The untouched frame has nowhere to move: dragged whole, it only rubber-bands, trailing the
    // finger at about half its speed. A touch inside it takes the nearest corner, which follows
    // the finger 1:1 (the exit check's "corner lands away from the finger").
    const whole = { ...bounds };
    const touch = { x: bounds.x + 40, y: bounds.y + 110 };
    const taken = grabAt(touch.x, touch.y, whole, bounds);
    expect(taken).toBe('topLeft');
    const dragged = dragCorner(whole, 'topLeft', 65, 67, bounds);
    expect({ x: dragged.x, y: dragged.y }).toEqual({ x: bounds.x + 65, y: bounds.y + 67 });
    expect(grabAt(bounds.x + bounds.width - 50, bounds.y + bounds.height - 90, whole, bounds)).toBe('bottomRight');
  });

  it('moves a corner with the finger 1:1 inside the photo, the opposite corner staying put', () => {
    expect(dragCorner(frame, 'topLeft', -30, 25, bounds)).toEqual({ height: 175, width: 180, x: 50, y: 145 });
    expect(dragCorner(frame, 'bottomRight', 40, 10, bounds)).toEqual({ height: 210, width: 190, x: 80, y: 120 });
  });

  it('rubber-bands a corner dragged past the photo edge, by Apple’s 0.55', () => {
    // The left edge sits 60 pt inside the photo; a 100 pt drag left goes 40 pt past it.
    const pulled = dragCorner(frame, 'topLeft', -100, 0, bounds);
    expect(pulled.x).toBeCloseTo(bounds.x - rubberBand(40, bounds.width, RUBBER_BAND));
    expect(pulled.x).toBeGreaterThan(bounds.x - 40);
    expect(pulled.x + pulled.width).toBe(frame.x + frame.width);
  });

  it('never lets a corner make the frame smaller than the minimum', () => {
    const squeezed = dragCorner(frame, 'bottomRight', -500, -500, bounds);
    expect(squeezed).toEqual({ height: MIN_FRAME, width: MIN_FRAME, x: frame.x, y: frame.y });
  });

  it('drags the whole frame 1:1, rubber-banding where it would leave the photo', () => {
    expect(moveFrame(frame, 10, -20, bounds)).toEqual({ ...frame, x: 90, y: 100 });
    const pushed = moveFrame(frame, 200, 0, bounds);
    const right = bounds.x + bounds.width - frame.width;
    expect(pushed.x).toBeGreaterThan(right);
    expect(pushed.x).toBeLessThan(frame.x + 200);
  });

  it('pinches around the point between the fingers, which stays between them', () => {
    const focal = { x: 155, y: 220 };
    const pinched = pinchFrame(frame, 0.5, focal.x, focal.y, 0, 0, bounds);
    expect(pinched.width).toBe(75);
    expect(pinched.height).toBe(100);
    // The focal point keeps its share of the frame: here, the middle.
    expect(pinched.x + pinched.width / 2).toBeCloseTo(focal.x);
    expect(pinched.y + pinched.height / 2).toBeCloseTo(focal.y);
    // Never larger than the photo.
    expect(pinchFrame(frame, 5, focal.x, focal.y, 0, 0, bounds).width).toBe(bounds.width);
  });

  it('comes to rest inside the photo when let go', () => {
    expect(settleRect({ height: 200, width: 150, x: 0, y: 30 }, bounds)).toEqual({ height: 200, width: 150, x: 20, y: 40 });
    expect(settleRect({ height: 30, width: 500, x: 0, y: 100 }, bounds)).toEqual({ height: MIN_FRAME, width: 300, x: 20, y: 100 });
  });

  it('knows when an edge meets the photo edge', () => {
    expect(touchesEdge(frame, bounds)).toBe(false);
    expect(touchesEdge({ ...frame, x: bounds.x }, bounds)).toBe(true);
  });

  it('crops nothing when the frame covers the whole photo, else the share it covers', () => {
    expect(cropShare(bounds, bounds)).toBeNull();
    expect(cropShare(frame, bounds)).toEqual({ height: 0.5, width: 0.5, x: 0.2, y: 0.2 });
  });

  it('turns a share into whole pixels inside the image', () => {
    expect(pixelCrop({ height: 0.5, width: 0.5, x: 0.2, y: 0.2 }, 3024, 4032)).toEqual({ height: 2016, originX: 605, originY: 806, width: 1512 });
    expect(pixelCrop({ height: 1.2, width: 1.2, x: 0.9, y: 0.9 }, 100, 100)).toEqual({ height: 10, originX: 90, originY: 90, width: 10 });
  });

  it('keeps the photo clear of the Android back-gesture strip, and the usual gutter elsewhere', () => {
    expect(stageGutter('android', 20)).toBe(ANDROID_EDGE_CLEAR);
    expect(stageGutter('android', 48)).toBe(48);
    expect(stageGutter('ios', 20)).toBe(20);
  });
});
