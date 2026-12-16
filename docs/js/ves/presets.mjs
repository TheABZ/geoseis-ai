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

export function sounding(preset) {
  const spacings = Array.from({ length: 33 }, (_, i) => 10 ** (i * Math.log10(600) / 32));
  let state = preset.seed;
  function uniform() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return (state + 0.5) / 4294967296;
  }
  const observed = forward(preset.model, spacings).map(value => {
    const gaussian = Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
    return value * (1 + 0.025 * gaussian);
  });
  return { spacings, observed };
}
