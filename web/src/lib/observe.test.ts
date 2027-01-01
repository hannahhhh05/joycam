import { expect, test } from 'vitest';
import { createObserver, headAngles, type Reading } from './observe';

const still: Omit<Reading, 't'> = { face: true, yaw: 4, pitch: 0, size: 0.3, brow: 0.1 };
const run = (parts: [number, Partial<Reading>][]) => {
  const observe = createObserver();
  let t = 0;
  return parts.flatMap(([n, over]) => Array.from({ length: n }, () => observe({ ...still, ...over, t: (t += 200) })).flat()).map((o) => o.text);
};

test('sitting still says nothing', () => expect(run([[40, {}]])).toEqual([]));
test('a sustained head turn is noted once, and the return', () => expect(run([[8, {}], [8, { yaw: 40 }], [4, {}]])).toEqual(['Head turned away from the screen', 'Head turned back to the screen']));
test('a brief glance is ignored', () => expect(run([[8, {}], [2, { yaw: 40 }], [6, {}]])).toEqual([]));
test('angles are relative to how the person normally sits', () => expect(run([[8, { yaw: 22 }], [8, { yaw: 30 }]])).toEqual([]));
test('leaving the frame is noted', () => expect(run([[8, {}], [6, { face: false }]])).toEqual(['Face left the camera view']));
test('observations never name a feeling', () => {
  const all = run([[8, {}], [8, { yaw: 40 }], [8, { size: 0.5 }], [8, { brow: 0.9 }], [8, { face: false }], [3, {}]]).join(' ');
  expect(all).not.toMatch(/confus|frustrat|angry|happy|sad|stress|bored/i);
});
test('head angles from a rotation matrix', () => {
  const a = Math.PI / 6;
  const m = [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1];
  expect(headAngles(m).yaw).toBeCloseTo(30);
  expect(headAngles(m).pitch).toBeCloseTo(0);
});
