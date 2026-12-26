import { forward } from './forward.mjs';

export const vesPresets = [
  {
    name: 'Basement complex aquifer · H',
    materials: ['Lateritic cover', 'Weathered aquifer', 'Crystalline basement'],
    model: { resistivities: [170, 36, 780], thicknesses: [6, 19] },
    seed: 103,
  },
  {
    name: 'Saline intrusion · Q',
    materials: ['Unsaturated sand', 'Brackish sand', 'Saline aquifer'],
    model: { resistivities: [280, 64, 9], thicknesses: [8, 27] },
    seed: 227,
  },
  {
    name: 'Resistive bedrock · A',
    materials: ['Conductive soil', 'Weathered rock', 'Resistive bedrock'],
    model: { resistivities: [28, 135, 680], thicknesses: [4, 17] },
    seed: 395,
  },
  {
    name: 'Buried conductive layer · KH',
    materials: ['Soil', 'Dry gravel', 'Saturated clay', 'Bedrock'],
    model: { resistivities: [95, 390, 44, 920], thicknesses: [3, 11, 24] },
    seed: 501,
  },
];

export function sounding(preset, array) {
  const spacings = Array.from({ length: 33 }, (_, i) => 10 ** (i * Math.log10(600) / 32));
  let state = preset.seed;
  function uniform() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return (state + 0.5) / 4294967296;
  }
  const observed = forward(preset.model, spacings, array).map(value => {
    const gaussian = Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
    return value * (1 + 0.025 * gaussian);
  });
  return { spacings, observed };
}

// Illustrative pairs for editing in the field-data drawer, not a field survey.
export const fieldExample = `AB/2 (m), Apparent Resistivity (Ohm-m)
0.5, 171
1, 165
2, 168
3, 163
5, 158
7, 147
10, 129
15, 100
20, 79
30, 63
50, 71
75, 101
100, 132
150, 186
250, 264
400, 360
800, 520`;

export function parseFieldData(text, array = 'schlumberger') {
  const pairs = [];
  const spacing = array === 'wenner' ? 'a' : 'AB/2';
  const heading = array === 'wenner' ? /^(?:a|wenner_a)(?:_m|\s*\(m\))?$/i : /^(?:ab\s*\/\s*2|ab_half_m)/i;
  let columns;
  for (const [index, line] of text.split(/\r\n?|\n/).entries()) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const fields = line.split(/[,\t]/).map(value => value.trim());
    if (!columns && [2, 3].includes(fields.length) && heading.test(fields[0]) &&
        /^(apparent|rho|ρ|observed)/i.test(fields[1])) {
      if (fields.length === 3 && !/^(uncertainty|error|sigma|σ)/i.test(fields[2])) {
        throw new RangeError('Label the third column uncertainty_pct or omit it.');
      }
      columns = fields.length;
      continue;
    }
    columns ??= fields.length;
    const values = fields.map(Number);
    if (![2, 3].includes(columns) || fields.length !== columns || !fields.every(value => /^\+?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) ||
        !values.every(value => Number.isFinite(value) && value > 0)) {
      throw new RangeError(`Line ${index + 1}: enter positive finite ${spacing} and resistivity values, with uncertainty (%) on every row or none.`);
    }
    pairs.push(values);
  }
  // Retain replicate observations and their weights in the least-squares fit.
  pairs.sort((a, b) => a[0] - b[0]);
  if (!pairs.length || pairs[0][0] === pairs.at(-1)[0]) {
    throw new RangeError(`Enter measurements at two or more distinct ${spacing} spacings.`);
  }
  const data = { spacings: pairs.map(pair => pair[0]), observed: pairs.map(pair => pair[1]) };
  if (columns === 3) data.uncertainty = pairs.map(pair => pair[2]);
  return data;
}
