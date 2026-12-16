/** @author Gabriel Chiazor Unomah (THEABZBRAND) */
import { schlumbergerFilter } from './schlumberger-filter.mjs';

const positive = value => Number.isFinite(value) && value > 0;

export function validateModel({ resistivities, thicknesses }) {
  if (!Array.isArray(resistivities) || !Array.isArray(thicknesses) ||
      resistivities.length < 1 || resistivities.length > 4 ||
      thicknesses.length !== resistivities.length - 1 ||
      ![...resistivities, ...thicknesses].every(positive)) {
    throw new RangeError('Use 1–4 positive finite resistivities and one thickness per finite layer.');
  }
}

// Pekeris/Koefoed recursion, starting at the bottom half-space.
function transform({ resistivities, thicknesses }, lambda) {
  let value = resistivities.at(-1);
  for (let i = thicknesses.length - 1; i >= 0; i -= 1) {
    const rho = resistivities[i];
    const tanh = Math.tanh(lambda * thicknesses[i]);
    value = (value + rho * tanh) / (1 + (value / rho) * tanh);
  }
  return value;
}

/** Ideal Schlumberger geometry (MN/AB → 0). Lengths in m, resistivities in Ω·m. */
export function forward(model, spacings) {
  validateModel(model);
  return Array.from(spacings, a => {
    if (!positive(a)) throw new RangeError('AB/2 spacings must be positive and finite.');
    if (model.resistivities.every(rho => rho === model.resistivities[0])) {
      return model.resistivities[0];
    }
    const prediction = schlumbergerFilter.reduce((sum, { weight, abscissa }) =>
      sum + weight * transform(model, abscissa / a), 0);
    if (!positive(prediction)) {
      throw new RangeError('The digital filter had a nonpositive or nonfinite response. Reduce the model contrast.');
    }
    return prediction;
  });
}

const types = { '++': 'A', '+-': 'K', '-+': 'H', '--': 'Q' };

export function curveType(resistivities) {
  const trends = resistivities.slice(1).map((rho, i) => {
    const change = Math.log(rho) - Math.log(resistivities[i]);
    if (Math.abs(change) < 1e-8) return '=';
    return change > 0 ? '+' : '-';
  });
  if (trends.every(trend => trend === '=')) return 'Flat';
  if (trends.length === 1) return trends[0] === '+' ? 'Rising' : 'Falling';
  return trends.slice(1).map((trend, i) => types[trends[i] + trend] ?? '–').join('');
}
