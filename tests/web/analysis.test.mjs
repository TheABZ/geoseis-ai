import assert from 'node:assert/strict';
import test from 'node:test';
import { compareFits, sensitivity } from '../../docs/js/ves/analysis.mjs';
import { forward } from '../../docs/js/ves/forward.mjs';
import { fitScore, invert, logRms } from '../../docs/js/ves/inversion.mjs';
import { parseFieldData, sounding, vesPresets } from '../../docs/js/ves/presets.mjs';
import { solveRays } from '../../docs/js/seismic/rays.mjs';
import { comparePicks, parsePicks, parseShots, receiverLayout } from '../../docs/js/seismic/survey.mjs';
import { pickCsv, seismicCsv, vesCsv } from '../../docs/js/csv.mjs';

const spacings = [0.5, 2, 6, 12, 20, 30, 50, 100, 200, 500];
const trial = { resistivities: [125, 65, 420], thicknesses: [9, 24] };

// Independent two-layer image potentials. Wenner uses their finite difference
// at a and 2a. Schlumberger uses the radial field at AB/2.
function images([top, base, h], a, array) {
  const k = (base - top) / (base + top);
  let response = 1;
  for (let m = 1; m <= 400; m++) {
    const z = 2 * m * h / a;
    const kernel = array === 'wenner'
      ? 2 * (1 / Math.hypot(1, z) - 1 / Math.hypot(2, z))
      : (1 + z * z) ** -1.5;
    response += 2 * k ** m * kernel;
  }
  return top * response;
}

test('Wenner response matches image potentials for resistive and conductive basements', () => {
  for (const base of [10, 450]) {
    const model = { resistivities: [100, base], thicknesses: [12] };
    const result = forward(model, spacings, 'wenner');
    result.forEach((v, i) => assert.ok(Math.abs(v / images([100, base, 12], spacings[i], 'wenner') - 1) < 0.0005));
  }
  const uniform = { resistivities: [75, 75, 75], thicknesses: [5, 10] };
  assert.deepEqual(forward(uniform, spacings, 'wenner'), spacings.map(() => 75));
  assert.throws(() => forward(trial, spacings, 'other'), RangeError);
});

test('Wenner import, prediction and robust CSV use adjacent spacing', () => {
  const text = 'wenner_a_m,observed_ohm_m,uncertainty_pct\n2,100,5\n5,110,2';
  const data = parseFieldData(text, 'wenner');
  assert.throws(() => parseFieldData(text), RangeError);
  assert.throws(() => parseFieldData('AB/2,observed\n2,5\n4,6', 'wenner'), RangeError);
  const [meta, header, row] = vesCsv(trial, { ...data, array: 'wenner', loss: 'huber' }).split('\r\n');
  assert.match(meta, /Weighted Log RMS=.*Huber score=/);
  assert.match(header, /^wenner_a_m,.*log10_residual,uncertainty_pct$/);
  assert.equal(Number(row.split(',')[2]), forward(trial, [2], 'wenner')[0]);
});

for (const array of ['schlumberger', 'wenner']) {
  test(array + ' log sensitivities agree with independent image-series derivatives', () => {
    const model = { resistivities: [100, 450], thicknesses: [12] };
    const parameters = [100, 450, 12];
    const columns = parameters.map((_, j) => sensitivity(model, spacings, array, j));
    for (const [i, a] of spacings.entries()) {
      for (const [j, p] of parameters.entries()) {
        const reference = sign => {
          const values = [...parameters];
          values[j] = p * (1 + sign * 1e-5);
          return images(values, a, array);
        };
        const slope = (reference(1) - reference(-1)) / (2e-5 * images(parameters, a, array));
        assert.ok(Math.abs(columns[j][i] - slope) < 0.001, `${a} m, parameter ${j}`);
      }
      // Scaling every resistivity by a constant scales apparent resistivity equally.
      assert.ok(Math.abs(columns[0][i] + columns[1][i] - 1) < 1e-7);
    }
    assert.throws(() => sensitivity(model, spacings, array, 3), RangeError);
  });

  test(array + ' Huber fit resists one gross error and still reports the full RMS', () => {
    const data = sounding(vesPresets[0], array);
    const clean = forward(vesPresets[0].model, data.spacings, array);
    for (const factor of [1, 50]) {
      const observed = data.observed.map((v, i) => i === 20 ? factor * v : v);
      const options = { model: trial, ...data, observed, array };
      const least = invert(options);
      const robust = invert({ ...options, loss: 'huber' });
      const prediction = forward(robust.model, data.spacings, array);
      assert.equal(robust.rms, logRms(prediction, observed));
      assert.equal(robust.score, robust.history.at(-1));
      const error = logRms(prediction, clean);
      const baseline = logRms(forward(least.model, data.spacings, array), clean);
      if (factor === 1) assert.ok(Math.abs(error - baseline) < 1e-4);
      else {
        assert.ok(error < baseline / 4);
        assert.ok(robust.score < robust.rms);
      }
    }
  });
}

test('Huber uses the original uncertainty weights on both sides of the threshold', () => {
  const expected = Math.sqrt((0.01 ** 2 + 0.25 * (0.1 * 1 - 0.05 ** 2)) / 1.25);
  assert.ok(Math.abs(fitScore([10 ** 0.01, 10], [1, 1], [2, 4], 'huber') - expected) < 1e-12);
  assert.throws(() => fitScore([2], [1], undefined, 'other'), RangeError);
});

test('four starts preserve held values and report distinct solutions to sparse data', () => {
  const model = { resistivities: [125.3, 65, 420], thicknesses: [9, 24.7] };
  const spacings = [2, 100];
  const observed = forward(trial, spacings);
  const options = { model, spacings, observed, starts: 4, fixed: [true, false, false, false, true] };
  const fits = compareFits(options);
  assert.equal(fits.length, 4);
  assert.equal(new Set(fits.map(f => f.start.thicknesses[0])).size, 4);
  for (const [i, fit] of fits.entries()) {
    for (const m of [fit.start, fit.model]) {
      assert.equal(m.resistivities[0], 125.3);
      assert.equal(m.thicknesses[1], 24.7);
    }
    if (i) assert.ok(fits[i - 1].score <= fit.score);
  }
  assert.ok(fits.some(f => f.rms < 0.001 && Math.abs(f.model.resistivities[2] - fits[0].model.resistivities[2]) > 1));
  assert.deepEqual(compareFits(options), fits);
});

test('reciprocal shot pairs reverse all ray paths and preserve travel times', () => {
  const solver = solveRays({ v1: 1500, v2: 2500, h: 100 });
  const left = solver.between(-50, 550);
  const right = solver.between(550, -50);
  for (const key of ['direct', 'reflected', 'head']) {
    assert.equal(left[key].time, right[key].time);
    assert.deepEqual(left[key].points, right[key].points.slice().reverse());
  }
  assert.equal(solver.between(200, 200).direct.time, 0);
  assert.equal(solver.between(50, 100).head, null);
  assert.throws(() => solver.between(NaN, 0), RangeError);
});

test('shot changes preserve receiver coordinates and update crossover coverage and arrivals CSV', () => {
  const model = { v1: 1500, v2: 2500, h: 100, spread: 600 };
  const layout = receiverLayout(600, 6, solveRays(model).critical, 600);
  assert.deepEqual(layout.positions, [100, 200, 300, 400, 500, 600]);
  assert.deepEqual(layout.offsets, [500, 400, 300, 200, 100, 0]);
  assert.equal(layout.beyond, 1);
  const shots = parseShots('0, 600, 0');
  assert.deepEqual(shots, [0, 600]);
  for (const bad of ['0,', 'NaN', '1e500', '0x10']) assert.throws(() => parseShots(bad), RangeError);
  const lines = seismicCsv(model, layout.positions, shots).trim().split('\r\n');
  assert.equal(lines.length, 14);
  assert.match(lines[1], /^shot_m,receiver_m,offset_m,/);
  assert.match(lines.at(-1), /^600,600,0,0,.*,,0$/);
});

test('multi-shot picks retain signed coordinates and export reciprocal predictions', () => {
  const header = 'shot_m,receiver_m,first_arrival_ms';
  const picks = parsePicks(header + '\n-100,500,345\n500\t-100\t347');
  const model = { v1: 1500, v2: 2500, h: 100 };
  const comparison = comparePicks(solveRays(model), picks);
  assert.equal(comparison.rows[0].predicted, comparison.rows[1].predicted);
  assert.match(pickCsv(model, comparison), /-100,500,600,345,.*\r\n500,-100,600,347,/);
  for (const bad of ['0,100,-1', '100,,5', '100,3', 'NaN,1,20']) {
    assert.throws(() => parsePicks(header + '\n' + bad), RangeError);
  }
});

test('a single free parameter on a bound still produces four distinct starts', () => {
  for (const value of [1, 10000]) {
    const fits = compareFits({
      model: { resistivities: [value, 100], thicknesses: [3] },
      spacings: [1, 10], observed: [50, 80], fixed: [false, true, true], starts: 4,
    });
    const starts = fits.map(fit => fit.start.resistivities[0]);
    assert.equal(new Set(starts).size, 4);
    assert.ok(starts.every(v => v >= 1 && v <= 10000));
  }
});
