// D. Guptasarma (1982), “Optimization of short digital linear filters for
// increased accuracy,” Geophysical Prospecting 30, 501–514.
// Ghosh (1971) introduced digital linear filtering of resistivity sounding curves.
// Published 19-point Schlumberger filter, transcribed with the grid convention
// in https://github.com/dong-hao/occam1ddc/blob/3e29ba6d84745ca576d440389c3ef76b20787b4e/src/jacob1.m
// The small weight-sum rounding residual is normalized for exact DC gain.
const weights = [
  0.00097112, -0.00102152, 0.00906965, 0.01404316, 0.09012,
  0.030171582, 0.99627084, 1.3690832, -2.99681171, 1.65464068,
  -0.59399277, 0.22329813, -0.10119309, 0.05186135, -0.02748647,
  0.01384932, -0.00599074, 0.00190463, -0.0003216,
];
const dcGain = weights.reduce((sum, weight) => sum + weight, 0);
export const schlumbergerFilter = weights.map((weight, i) => ({
  abscissa: Math.exp((i + 1) * Math.log(10) / 6 - 2.1719),
  weight: weight / dcGain,
}));
