import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solveRays } from '../../docs/js/seismic/rays.mjs';

const model = { v1: 1500, v2: 2500, h: 100 };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} vs ${b}`);

test('surface direct, reflection, and head-wave times and paths', () => {
  const { at, critical } = solveRays(model);
  const arrivals = at(600);
  close(arrivals.direct.time, 600 / 1500);
  close(arrivals.reflected.time, Math.sqrt(400000) / 1500);
  close(arrivals.head.time, 2 / 18.75 + 600 / 2500);
  close(critical.angle, Math.asin(0.6));
  close(critical.distance, 150);
  close(critical.interceptTime, 0.10666666666666667);
  assert.deepEqual(arrivals.reflected.points, [[0, 0], [300, 100], [600, 0]]);
  arrivals.head.points.flat().forEach((value, i) => {
    close(value, [0, 0, 75, 100, 525, 100, 600, 0][i]);
  });
  assert.equal(arrivals.first, 'head');
});

test('head wave starts at the critical distance and crosses the direct arrival later', () => {
  const { at, critical } = solveRays(model);
  assert.equal(at(critical.distance - 0.001).head, null);
  const onset = at(critical.distance);
  close(onset.head.time, onset.reflected.time);
  assert.equal(onset.first, 'direct');
  close(critical.crossover, 400);
  const crossover = at(critical.crossover);
  close(crossover.direct.time, crossover.head.time);
});

test('equal or decreasing velocity produces only direct and reflected arrivals', () => {
  for (const v2 of [1500, 1000]) {
    const { at, critical } = solveRays({ ...model, v2 });
    assert.equal(critical, null);
    assert.equal(at(1000).head, null);
    assert.equal(at(1000).first, 'direct');
  }
});
