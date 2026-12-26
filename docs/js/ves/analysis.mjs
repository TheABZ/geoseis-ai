import { forward } from './forward.mjs';
import { invert, MODEL_BOUNDS } from './inversion.mjs';

// Logarithmic derivatives are dimensionless and independent of log base.
export function sensitivity(model, spacings, array, index) {
  const n = model.resistivities.length;
  const values = [...model.resistivities, ...model.thicknesses];
  if (!Number.isInteger(index) || index < 0 || index >= values.length) {
    throw new RangeError('Choose an existing layer parameter.');
  }
  const step = 1e-4;
  function perturbed(delta) {
    const trial = [...values];
    trial[index] *= Math.exp(delta);
    return forward({ resistivities: trial.slice(0, n), thicknesses: trial.slice(n) }, spacings, array);
  }
  const plus = perturbed(step);
  const minus = perturbed(-step);
  return plus.map((value, i) => (Math.log(value) - Math.log(minus[i])) / (2 * step));
}

function startingModels({ model, fixed, starts }) {
  if (starts === undefined || starts === 1) return [model];
  if (starts !== 4) throw new RangeError('Choose one or four starting models.');
  const n = model.resistivities.length;
  const values = [...model.resistivities, ...model.thicknesses];
  // Reproducible log-space perturbations, with fixed parameters copied exactly.
  return [model, ...[-1, 1, 0.5].map((direction, run) => {
    const trial = values.map((value, i) => {
      if (fixed?.[i]) return value;
      const [min, max] = i < n ? MODEL_BOUNDS.resistivity : MODEL_BOUNDS.thickness;
      const sign = direction === 0.5 || i % 2 === 0 ? 1 : -1;
      // Near a bound, move all three trials inward to avoid duplicate starts.
      const shift = value * 10 ** -0.45 < min ? 0.225 * (run + 1)
        : value * 10 ** 0.45 > max ? -0.225 * (run + 1) : 0.45 * direction * sign;
      return value * 10 ** shift;
    });
    return { resistivities: trial.slice(0, n), thicknesses: trial.slice(n) };
  })];
}

export function compareFits(options, report = () => {}) {
  const fits = [];
  for (const [index, start] of startingModels(options).entries()) {
    try {
      const result = invert({ ...options, model: start }, (iteration, score) => report(index, iteration, score));
      fits.push({ ...result, start, index });
    } catch (error) {
      // An extreme perturbed model can be outside the filter's usable range.
      if (!index || !(error instanceof RangeError)) throw error;
      fits.push({ index, start, error: error.message });
    }
  }
  return fits.sort((a, b) => (a.score ?? Infinity) - (b.score ?? Infinity));
}
