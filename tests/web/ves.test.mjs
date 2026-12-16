import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { curveType, forward } from '../../docs/js/ves/forward.mjs';
import { darZarrouk } from '../../docs/js/ves/dar-zarrouk.mjs';
import { invert, logRms } from '../../docs/js/ves/inversion.mjs';
import { sounding, vesPresets } from '../../docs/js/ves/presets.mjs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/ves-two-layer.json', import.meta.url), 'utf8'));
const close = (actual, expected, relativeTolerance = 1e-9) =>
  assert.ok(Math.abs(actual / expected - 1) <= relativeTolerance, `${actual} vs ${expected}`);

test('homogeneous half-space and equivalent homogeneous layers give flat responses', () => {
  for (const model of [
    { resistivities: [125], thicknesses: [] },
    { resistivities: [125, 125, 125], thicknesses: [2, 40] },
  ]) {
    assert.deepEqual(forward(model, [0.01, 1, 100, 10000]), [125, 125, 125, 125]);
  }
});

test('VES response tends to the top-layer and half-space resistivities', () => {
  for (const { model } of vesPresets) {
    const [shallow, deep] = forward(model, [1e-6, 1e12]);
    close(shallow, model.resistivities[0]);
    close(deep, model.resistivities.at(-1), 1e-7);
  }
});

test('finite-layer Dar Zarrouk parameters exclude the half-space', () => {
  const model = { resistivities: [100, 40, 2000], thicknesses: [5, 8] };
  assert.deepEqual(darZarrouk(model), { S: 0.25, T: 820 });
});

test('19-point filter agrees with the two-layer image-source fixture within 0.01%', () => {
  const predicted = forward(fixture.model, fixture.spacings);
  predicted.forEach((value, i) => close(value, fixture.apparent[i], 0.0001));
});

test('conductive half-space matches the image-source series within 0.05%', () => {
  const model = { resistivities: [100, 10], thicknesses: [12] };
  const spacings = [...fixture.spacings, 24];
  const k = (10 - 100) / (10 + 100);
  forward(model, spacings).forEach((value, i) => {
    let images = 0;
    for (let m = 1; m <= 400; m += 1) {
      images += k ** m / (1 + (2 * m * 12 / spacings[i]) ** 2) ** 1.5;
    }
    close(value, 100 * (1 + 2 * images), 0.0005);
  });
});

test('curve classification follows each overlapping three-layer sequence', () => {
  const samples = [
    [[1, 2, 3], 'A'], [[3, 2, 4], 'H'], [[1, 4, 2], 'K'], [[4, 3, 2], 'Q'],
    [[4, 1, 5, 3], 'HK'], [[1, 5, 3, 6], 'KH'], [[4, 1, 3, 6], 'HA'],
    [[6, 4, 1, 3], 'QH'], [[1, 1], 'Flat'], [[1, 2], 'Rising'],
  ];
  for (const [values, expected] of samples) assert.equal(curveType(values), expected);
});

test('deterministic noisy presets are positive and distinct from the true response', () => {
  for (const preset of vesPresets) {
    const data = sounding(preset);
    assert.deepEqual(sounding(preset), data);
    assert.ok(data.observed.every(value => value > 0));
    assert.ok(logRms(forward(preset.model, data.spacings), data.observed) > 0);
  }
});

test('log RMS uses base-10 ratios and rejects invalid or unmatched inputs', () => {
  assert.equal(logRms([100, 1], [10, 10]), 1);
  assert.throws(() => logRms([100], [0]), RangeError);
  assert.throws(() => logRms([100, 100], [10]), RangeError);
  assert.throws(() => logRms(new Array(2), [10, 20]), RangeError);
  assert.throws(() => forward(fixture.model, [0]), RangeError);
});

test('bounded inversion reduces noisy misfit and reports monotone best history', () => {
  const data = sounding(vesPresets[0]);
  const model = { resistivities: [125, 65, 420], thicknesses: [9, 24] };
  const updates = [];
  const result = invert({ ...data, model }, (iteration, rms) => {
    assert.equal(iteration, updates.length);
    updates.push(rms);
  });
  assert.deepEqual(result.history, updates);
  assert.ok(updates.every((rms, i) => i === 0 || rms <= updates[i - 1]));
  assert.ok(result.rms < 0.25 * updates[0], `${result.rms} vs ${updates[0]}`);
  close(result.rms, logRms(forward(result.model, data.spacings), data.observed));
  assert.ok(result.model.resistivities.every(rho => rho >= 1 && rho <= 10000));
  assert.ok(result.model.thicknesses.every(h => h >= 0.2 && h <= 500));
});
