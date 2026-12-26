/** @author Gabriel Chiazor Unomah (THEABZBRAND) */

/** Surface source and receivers over a horizontal interface, SI units. */
export function solveRays({ v1, v2, h }) {
  if (![v1, v2, h].every(value => Number.isFinite(value) && value > 0)) {
    throw new RangeError('Velocities and depth must be positive and finite.');
  }

  let critical = null;
  if (v2 > v1) {
    const ratio = v1 / v2;
    const cos = Math.sqrt((1 - ratio) * (1 + ratio));
    critical = {
      angle: Math.asin(ratio),
      distance: 2 * h * ratio / cos,
      interceptTime: 2 * h * cos / v1,
      crossover: 2 * h * cos / (1 - ratio),
    };
  }

  function at(x) {
    if (!Number.isFinite(x) || x < 0) throw new RangeError('Offset must be finite and nonnegative.');
    const source = [0, 0];
    const receiver = [x, 0];
    const direct = { time: x / v1, points: [source, receiver] };
    const reflected = { time: Math.hypot(x, 2 * h) / v1, points: [source, [x / 2, h], receiver] };
    const leg = critical ? critical.distance / 2 : 0;
    const head = critical && x >= critical.distance ? {
      time: critical.interceptTime + x / v2,
      points: [source, [leg, h], [x - leg, h], receiver],
    } : null;
    const first = head && head.time < direct.time ? 'head' : 'direct';
    return { direct, reflected, head, first };
  }

  // Reflect and translate the zero-offset solution into survey coordinates.
  function between(shot, receiver) {
    if (![shot, receiver].every(Number.isFinite)) throw new RangeError('Use finite survey coordinates.');
    const direction = receiver < shot ? -1 : 1;
    const arrivals = at(Math.abs(receiver - shot));
    for (const wave of [arrivals.direct, arrivals.reflected, arrivals.head]) {
      if (!wave) continue;
      wave.points = wave.points.map(([x, depth]) => [shot + direction * x, depth]);
      wave.points[wave.points.length - 1] = [receiver, 0];
    }
    return arrivals;
  }

  return { critical, at, between };
}
