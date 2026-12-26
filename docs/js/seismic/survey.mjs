// The first receiver is one interval from the survey origin, independent of shot position.
export const receiverCounts = [6, 12, 24, 36, 48];

export function receiverLayout(spread, count, critical, shot = 0) {
  if (!Number.isFinite(spread) || spread <= 0 || !receiverCounts.includes(count)) {
    throw new RangeError('Choose a positive spread and a supported receiver count.');
  }
  const spacing = spread / count;
  const positions = Array.from({ length: count }, (_, i) => spread * (i + 1) / count);
  const offsets = positions.map(x => Math.abs(x - shot));
  const beyond = critical ? offsets.filter(x => x > critical.crossover).length : 0;
  return { spacing, positions, offsets, beyond, maxOffset: Math.max(...offsets) };
}

export const pickExample = `offset_m,first_arrival_ms
200,113
600,330
1000,561
1400,776
1800,1004
2200,1218
2600,1450
3000,1625`;

const decimal = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
// Keep coordinates small enough to square travel times at the slowest velocity.
const coordinate = value => decimal.test(value) && Number.isFinite((Number(value) * 10) ** 2);

export function parseShots(text) {
  const values = text.split(',').map(v => v.trim());
  if (!values.every(coordinate)) throw new RangeError('Enter shot positions in metres separated by commas.');
  return [...new Set(values.map(Number))];
}

export function parsePicks(text) {
  const picks = [];
  let header = true;
  let coordinates = false;
  for (const [i, line] of text.split(/\r\n?|\n/).entries()) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const fields = line.split(/[,\t]/).map(field => field.trim());
    if (header) {
      header = false;
      coordinates = fields.join(',') === 'shot_m,receiver_m,first_arrival_ms';
      if (coordinates || fields.join(',') === 'offset_m,first_arrival_ms') continue;
    }
    const observed = Number(fields.at(-1));
    const shot = coordinates ? Number(fields[0]) : 0;
    const receiver = Number(fields.at(-2));
    if (fields.length !== (coordinates ? 3 : 2) || !fields.slice(0, -1).every(coordinate) ||
        !decimal.test(fields.at(-1)) || !Number.isFinite(observed ** 2) || observed < 0 ||
        (!coordinates && receiver < 0)) {
      throw new RangeError(`Line ${i + 1}: enter ${coordinates ? 'shot and receiver coordinates' : 'a nonnegative offset'} (m) and a nonnegative time (ms).`);
    }
    const offset = Math.abs(receiver - shot);
    picks.push(coordinates ? { shot, receiver, offset, observed } : { offset, observed });
  }
  if (!picks.length) throw new RangeError('Provide at least one first-arrival pick.');
  return picks.sort((a, b) => a.offset - b.offset);
}

export function comparePicks(solver, picks) {
  if (!picks.length) return null;
  const rows = picks.map(pick => {
    const arrivals = solver.at(pick.offset);
    const predicted = arrivals[arrivals.first].time * 1000;
    return { ...pick, predicted, residual: predicted - pick.observed };
  });
  const rms = Math.sqrt(rows.reduce((sum, row) => sum + row.residual ** 2 / rows.length, 0));
  return { rows, rms };
}
