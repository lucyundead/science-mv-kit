import { expect, test } from 'bun:test';
import { CUTS, Shots, take } from '../src/scenes/_cam';

const poses = [{ t: 10, yaw: -0.4, d: 16 }, { t: 14, yaw: 0, d: 11 }, { t: 18, yaw: 0.3, d: 9 }];
const s = new Shots([...take(poses), ...take([{ t: 18, yaw: 1, d: 5 }, { t: 22, yaw: 1.2, d: 4 }])], 22);

test('a take passes through its poses, turns one way and does not jump', () => {
  for (const p of poses.slice(0, 2)) { const q = s.pose(p.t); expect(q.yaw!).toBeCloseTo(p.yaw, 6); expect(q.d).toBeCloseTo(p.d, 6); }
  for (let t = 10; t < 17.98; t += 0.01) { const d = s.pose(t + 0.01).yaw! - s.pose(t).yaw!; expect(d).toBeGreaterThanOrEqual(-1e-9); expect(d).toBeLessThan(0.01); }
});
test('only a new group of poses is a hard cut', () => { expect(CUTS).toEqual([18]); expect(s.pose(18).yaw!).toBeCloseTo(1, 6); });
test('the page follows the camera, late by at most 0.11 rad', () => { for (let t = 10; t < 22; t += 0.05) expect(Math.abs(s.pose(t, true).yaw! - s.pose(t).yaw!)).toBeLessThanOrEqual(0.11 + 1e-9); });
