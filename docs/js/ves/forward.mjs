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

// A Wenner-alpha quadrupole samples a potential difference between a and 2a.
// Its response is 2a ∫[a,2a] rho_S(r)/r² dr, where rho_S is the ideal
// Schlumberger field response. With t = 2(1 - a/r), integrate on [0,1]
// using six-point Gauss–Legendre quadrature. Combine the filters once.
const wennerFilter = [
  [0.2386191860831969, 0.4679139345726910],
  [0.6612093864662645, 0.3607615730481386],
  [0.9324695142031521, 0.1713244923791704],
].flatMap(([node, w]) => [-node, node].flatMap(u =>
  schlumbergerFilter.map(({ abscissa, weight }) => ({
    abscissa: abscissa * (3 - u) / 4, weight: weight * w / 2,
  }))));

/** Lengths in m (Schlumberger AB/2 or Wenner a), resistivities in Ω·m. */
export function forward(model, spacings, array = 'schlumberger') {
  validateModel(model);
  if (!['schlumberger', 'wenner'].includes(array)) throw new RangeError('Unknown electrode array.');
  const filter = array === 'wenner' ? wennerFilter : schlumbergerFilter;
  return Array.from(spacings, a => {
    if (!positive(a)) throw new RangeError('Electrode spacings must be positive and finite.');
    if (model.resistivities.every(rho => rho === model.resistivities[0])) {
      return model.resistivities[0];
    }
    const prediction = filter.reduce((sum, { weight, abscissa }) =>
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
