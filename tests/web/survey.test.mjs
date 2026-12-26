import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFieldData } from '../../docs/js/ves/presets.mjs';
import { forward } from '../../docs/js/ves/forward.mjs';
import { invert, logResidual, logRms } from '../../docs/js/ves/inversion.mjs';
import { pickCsv, vesCsv } from '../../docs/js/csv.mjs';
import { solveRays } from '../../docs/js/seismic/rays.mjs';
import { comparePicks, parsePicks, pickExample, receiverCounts, receiverLayout } from '../../docs/js/seismic/survey.mjs';

const model = { resistivities: [100, 100], thicknesses: [5] };
const seismic = { v1: 1500, v2: 2500, h: 100 };
const solver = solveRays(seismic);

test('uncertainty stays with each reading during sorting and CSV export', () => {
  const data = parseFieldData('AB_half_m,observed_ohm_m,uncertainty_pct\n20,10,4\n1,100,2\n20,1000,8');
  assert.deepEqual(data.uncertainty, [2, 4, 8]);
  const [meta, header, ...rows] = vesCsv(model, data).split('\r\n');
  assert.match(meta, /Weighted Log RMS=/);
  assert.match(header, /log10_residual,uncertainty_pct$/);
  assert.deepEqual(rows, ['1,100,100,0,2', '20,10,100,1,4', '20,1000,100,-1,8', '']);
});

test('invalid or incomplete uncertainty columns cannot silently change the objective', () => {
  for (const text of ['1,100,2\n2,200', '1,100,0\n2,200,2', '1,100,2\n2,200,Infinity',
    'AB/2,observed,depth\n1,100,3\n2,200,2']) {
    assert.throws(() => parseFieldData(text), RangeError);
  }
  for (const sigma of [[2], [0, 1], [-1, 1], [2, NaN]]) {
    assert.throws(() => logRms([1, 2], [1, 2], sigma), RangeError);
  }
});

test('signed log residuals and inverse-variance RMS agree with hand calculations', () => {
  assert.equal(logResidual(100, 10), 1);
  assert.equal(logResidual(10, 100), -1);
  const pred = [10, 100], obs = [10, 10];
  assert.equal(logRms(pred, obs, [3, 3]), logRms(pred, obs));
  assert.equal(logRms(pred, obs, [2, 4]), Math.sqrt(1 / 5));
  assert.equal(logRms(pred, obs, [1e-250, 2e-250]), Math.sqrt(1 / 5));
});

test('one free parameter fits the weighted geometric mean in a homogeneous earth', () => {
  const result = invert({ model: { resistivities: [50], thicknesses: [] },
    spacings: [1, 2], observed: [10, 100], uncertainty: [1, 2] });
  assert.ok(Math.abs(Math.log10(result.model.resistivities[0]) - 1.2) < 1e-5);
});

test('fixed resistivity and thickness stay exact while the free parameter converges', () => {
  const start = { resistivities: [112.345, 200], thicknesses: [8.123] };
  const spacings = [1, 5, 10, 50, 100];
  const observed = forward({ ...start, resistivities: [112.345, 450] }, spacings);
  const args = { model: start, spacings, observed };
  const result = invert({ ...args, fixed: [true, false, true] });
  assert.equal(result.model.resistivities[0], 112.345);
  assert.equal(result.model.thicknesses[0], 8.123);
  assert.ok(Math.abs(result.model.resistivities[1] - 450) < 0.01);
  for (const fixed of [[true, true, true], [false], [1, 0, 0]]) {
    assert.throws(() => invert({ ...args, fixed }), RangeError);
  }
});

test('receiver coverage excludes crossover ties and respects velocity reversals', () => {
  for (const count of receiverCounts) {
    const layout = receiverLayout(600, count, solver.critical);
    assert.equal(layout.offsets.length, count);
    assert.equal(layout.spacing, 600 / count);
    assert.equal(layout.offsets.at(-1), 600);
    assert.equal(layout.beyond, count / 3);
    assert.equal(receiverLayout(600, count, null).beyond, 0);
  }
  assert.throws(() => receiverLayout(600, 0, null), RangeError);
});

test('pick import accepts tabular data, replicate offsets and zero, and reports invalid lines', () => {
  assert.equal(parsePicks(pickExample).length, 8);
  assert.deepEqual(parsePicks('# picks\r\n15\t10\n0,0\n15,12'), [
    { offset: 0, observed: 0 }, { offset: 15, observed: 10 }, { offset: 15, observed: 12 },
  ]);
  for (const row of ['-1,20', '12,', '2,-5', '50,1e999', '1,2,3', '5,0xff']) {
    assert.throws(() => parsePicks('0,0\n' + row), /Line 2/);
  }
  assert.throws(() => parsePicks('# no picks'), RangeError);
});

test('first-arrival comparisons evaluate the actual offsets on both branches', () => {
  const picks = parsePicks('75,47\n600,350.6666666666667');
  const comparison = comparePicks(solver, picks);
  assert.equal(comparison.rows[0].residual, 3);
  assert.ok(Math.abs(comparison.rows[1].residual + 4) < 1e-10);
  assert.ok(Math.abs(comparison.rms - Math.sqrt(12.5)) < 1e-10);
  assert.match(pickCsv(seismic, comparison), /offset_m,observed_ms,predicted_ms,residual_ms\r\n75,47,50,3/);
  const reversal = solveRays({ ...seismic, v2: 1000 });
  assert.equal(comparePicks(reversal, picks).rows[1].predicted, 400);
  assert.equal(comparePicks(solver, []), null);
});
