import test from 'node:test';
import assert from 'node:assert/strict';
import { fieldExample, parseFieldData } from '../../docs/js/ves/presets.mjs';
import { vesCsv, seismicCsv } from '../../docs/js/csv.mjs';
import { invert, logRms } from '../../docs/js/ves/inversion.mjs';
import { forward } from '../../docs/js/ves/forward.mjs';

test('field input accepts headers, line endings, tabs, decimals and repeated offsets', () => {
  const pairs = parseFieldData('# survey\r\nAB/2 (m)\tApparent Resistivity (Ohm-m)\r\n 30, 5e1\n\n.5\t25\n30, 52');
  assert.deepEqual(pairs, { spacings: [0.5, 30, 30], observed: [25, 50, 52] });
});

test('field input rejects insufficient, malformed, nonpositive and nonfinite observations', () => {
  for (const input of ['', '1,10', '1,10\n1,20', 'one,2\n2,30', '1,2\n2,3,4', '0,3\n2,3',
    '1,30\n2,-1', '1,30\n2,0', '1,30\n2,', '1,30\nNaN,2', '1,30\n2,1e400', '1,30\n2,0xff']) {
    assert.throws(() => parseFieldData(input), RangeError, input);
  }
  assert.throws(() => parseFieldData('1,20\n\n3,xyz'), /Line 3/);
});

test('field example works with the existing forward and inversion engines', () => {
  const data = parseFieldData(fieldExample);
  const model = { resistivities: [125, 65, 420], thicknesses: [9, 24] };
  assert.ok(invert({ model, ...data }).rms < logRms(forward(model, data.spacings), data.observed));
});

test('VES CSV uses signed log10(predicted/observed) and reports finite-layer properties', () => {
  const model = { resistivities: [100, 100], thicknesses: [5] };
  const data = { spacings: [0.5, 1500], observed: [10, 1000] };
  assert.deepEqual(vesCsv(model, data).split('\r\n'), [
    '# rho_ohm_m=[100 100]; h_m=[5]; S=0.05 S; T=500 ohm*m^2; Log RMS=1',
    'AB_half_m,observed_ohm_m,predicted_ohm_m,log10_residual',
    '0.5,10,100,1', '1500,1000,100,-1', '',
  ]);
  assert.match(vesCsv(model, { spacings: [1] }), /1,,100,\r\n$/);
});

test('seismic CSV converts to ms, leaves absent branches empty, and switches first arrival', () => {
  const model = { v1: 1500, v2: 2500, h: 100, spread: 600 };
  const [meta, header, early, late] = seismicCsv(model, [75, 600]).split('\r\n');
  assert.match(meta, /v1_m_s=1500; v2_m_s=2500;.*x_cross_m=400/);
  assert.equal(header, 'offset_m,t_direct_ms,t_reflected_ms,t_head_ms,first_arrival_ms');
  assert.match(early, /^75,50,[\d.]+,,50$/);
  const [, direct, , head, first] = late.split(',').map(Number);
  assert.equal(direct, 400);
  assert.ok(Math.abs(head - 346.6666666667) < 1e-8);
  assert.equal(first, head);
  const reversed = seismicCsv({ ...model, v2: 1350 }, [600]);
  assert.match(reversed, /x_cross_m=N\/A/);
  assert.match(reversed, /,,400\r\n$/);
  assert.doesNotMatch(reversed, /NaN|undefined|null/);
});
