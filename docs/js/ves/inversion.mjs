import { forward, validateModel } from './forward.mjs';

export const MODEL_BOUNDS = { resistivity: [1, 10000], thickness: [0.2, 500] };

export const logResidual = (predicted, observed) => Math.log10(predicted) - Math.log10(observed);

// In log10 units, this transition corresponds to a ratio of about 1.12.
export const HUBER_DELTA = 0.05;

export function logRms(predicted, observed, uncertainty) {
  return fitScore(predicted, observed, uncertainty, 'squared');
}

export function fitScore(predicted, observed, uncertainty, loss = 'squared') {
  if (!['squared', 'huber'].includes(loss)) throw new RangeError('Unknown loss.');
  if (!observed.length || predicted.length !== observed.length) {
    throw new RangeError('Provide matched, nonempty resistivity arrays.');
  }
  if (uncertainty !== undefined && (uncertainty.length !== observed.length ||
      !uncertainty.every(sigma => Number.isFinite(sigma) && sigma > 0))) {
    throw new RangeError('Provide a positive finite uncertainty (%) for every reading.');
  }
  // Scaling by the smallest percentage keeps relative weights at or below one.
  const minimum = uncertainty?.reduce((a, b) => Math.min(a, b));
  let squared = 0, totalWeight = 0;
  for (let i = 0; i < observed.length; i += 1) {
    const value = predicted[i];
    if (![value, observed[i]].every(item => Number.isFinite(item) && item > 0)) {
      throw new RangeError('Resistivities must be positive and finite.');
    }
    const weight = uncertainty ? (minimum / uncertainty[i]) ** 2 : 1;
    const residual = Math.abs(logResidual(value, observed[i]));
    squared += weight * (loss === 'huber' && residual > HUBER_DELTA
      ? HUBER_DELTA * (2 * residual - HUBER_DELTA) : residual ** 2);
    totalWeight += weight;
  }
  return Math.sqrt(squared / totalWeight);
}

/** Bounded Nelder–Mead over log10 resistivities and thicknesses. */
export function invert({ model, spacings, observed, uncertainty, fixed, array, loss, maxIterations = 320 }, report = () => {}) {
  validateModel(model);
  fitScore(observed, observed, uncertainty, loss);
  if (spacings.length !== observed.length ||
      !Array.from(spacings).every(value => value > 0 && Number.isFinite(value))) {
    throw new RangeError('Provide one positive finite spacing per observation.');
  }
  if (!Number.isInteger(maxIterations) || maxIterations < 1) {
    throw new RangeError('Use a positive integer iteration limit.');
  }
  const count = model.resistivities.length;
  // Fixed entries stay in physical units, outside the optimizer's simplex.
  const values = [...model.resistivities, ...model.thicknesses];
  if (fixed !== undefined && (fixed.length !== values.length || !fixed.every(v => typeof v === 'boolean'))) {
    throw new RangeError('Provide one fixed flag per resistivity and thickness.');
  }
  const free = values.map((_, i) => i).filter(i => !fixed?.[i]);
  if (!free.length) throw new RangeError('Release at least one parameter to run inversion.');
  const initial = free.map(i => Math.log10(values[i]));
  const bounds = free.map(i => {
    const interval = i < count ? MODEL_BOUNDS.resistivity : MODEL_BOUNDS.thickness;
    return interval.map(Math.log10);
  });

  function evaluate(point) {
    const x = point.map((value, i) => Math.min(bounds[i][1], Math.max(bounds[i][0], value)));
    const physical = [...values];
    free.forEach((index, i) => { physical[index] = 10 ** x[i]; });
    const candidate = { resistivities: physical.slice(0, count), thicknesses: physical.slice(count) };
    let score = Infinity;
    try {
      score = fitScore(forward(candidate, spacings, array), observed, uncertainty, loss);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
    return { x, model: candidate, score };
  }

  const start = evaluate(initial);
  if (!Number.isFinite(start.score)) throw new RangeError('The starting model has an invalid response.');
  const simplex = [start, ...start.x.map((value, i) => {
    const point = [...start.x];
    point[i] += value + 0.16 <= bounds[i][1] ? 0.16 : -0.16;
    return evaluate(point);
  })];
  const history = [start.score];
  report(0, start.score);
  let converged = false;
  for (let iteration = 1; iteration <= maxIterations; iteration += 1) {
    simplex.sort((a, b) => a.score - b.score);
    const best = simplex[0];
    const worst = simplex.at(-1);
    const secondWorst = simplex.at(-2);
    const centroid = best.x.map((_, i) =>
      simplex.slice(0, -1).reduce((sum, vertex) => sum + vertex.x[i], 0) / best.x.length);
    const trial = scale => evaluate(centroid.map((value, i) => value + scale * (value - worst.x[i])));
    const reflected = trial(1);
    if (reflected.score < best.score) {
      const expanded = trial(2);
      simplex[simplex.length - 1] = expanded.score < reflected.score ? expanded : reflected;
    } else if (reflected.score < secondWorst.score) {
      simplex[simplex.length - 1] = reflected;
    } else {
      const outside = reflected.score < worst.score;
      const contracted = trial(outside ? 0.5 : -0.5);
      if (contracted.score < (outside ? reflected.score : worst.score)) {
        simplex[simplex.length - 1] = contracted;
      } else {
        for (let i = 1; i < simplex.length; i += 1) {
          simplex[i] = evaluate(best.x.map((value, j) => (value + simplex[i].x[j]) / 2));
        }
      }
    }
    const score = Math.min(...simplex.map(vertex => vertex.score));
    history.push(score);
    report(iteration, score);
    const diameter = Math.max(...simplex.flatMap(vertex => vertex.x.map((value, i) => Math.abs(value - best.x[i]))));
    if (diameter < 1e-5) {
      converged = true;
      break;
    }
  }
  simplex.sort((a, b) => a.score - b.score);
  const best = simplex[0];
  const rms = logRms(forward(best.model, spacings, array), observed, uncertainty);
  return { model: best.model, score: best.score, rms, history, converged };
}
