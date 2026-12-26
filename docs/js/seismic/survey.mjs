// The source is at zero. The first receiver is one interval from the source.
export const receiverCounts = [6, 12, 24, 36, 48];

export function receiverLayout(spread, count, critical) {
  if (!Number.isFinite(spread) || spread <= 0 || !receiverCounts.includes(count)) {
    throw new RangeError('Choose a positive spread and a supported receiver count.');
  }
  const spacing = spread / count;
  const offsets = Array.from({ length: count }, (_, i) => spread * (i + 1) / count);
  const beyond = critical ? offsets.filter(x => x > critical.crossover).length : 0;
  return { spacing, offsets, beyond };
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

export function parsePicks(text) {
  const picks = [];
  let header = true;
  for (const [i, line] of text.split(/\r\n?|\n/).entries()) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const fields = line.split(/[,\t]/).map(field => field.trim());
    if (header && fields[0] === 'offset_m' && fields[1] === 'first_arrival_ms' && fields.length === 2) {
      header = false;
      continue;
    }
    header = false;
    const [offset, observed] = fields.map(Number);
    // The slowest allowed direct wave takes 5 ms/m. Its squared residual
    // must remain representable even when velocities change after import.
    if (fields.length !== 2 || !fields.every(v => /^\+?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v)) ||
        !Number.isFinite((offset * 5) ** 2) || !Number.isFinite(observed ** 2) || offset < 0 || observed < 0) {
      throw new RangeError(`Line ${i + 1}: enter a nonnegative offset (m) and time (ms) separated by a comma or tab.`);
    }
    picks.push({ offset, observed });
  }
  if (!picks.length) throw new RangeError('Provide at least one first-arrival pick.');
  return picks.sort((a, b) => a.offset - b.offset);
}

export function comparePicks(solver, picks) {
  if (!picks.length) return null;
  const rows = picks.map(({ offset, observed }) => {
    const arrivals = solver.at(offset);
    const predicted = arrivals[arrivals.first].time * 1000;
    return { offset, observed, predicted, residual: predicted - observed };
  });
  const rms = Math.sqrt(rows.reduce((sum, row) => sum + row.residual ** 2 / rows.length, 0));
  return { rows, rms };
}
