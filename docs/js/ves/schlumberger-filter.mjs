// D. Guptasarma (1982), “Optimization of short digital linear filters for
// increased accuracy,” Geophysical Prospecting 30, 501–514.
// Ghosh (1971) introduced digital linear filtering of resistivity sounding curves.
// The 19 weights sum to unity and must be paired with this log10 grid.
// Equivalent natural-log grid and coefficients in F. M. Barboza's implementation:
// https://github.com/GuiMedeirox/tcc/blob/739bdc9fab889c3c074146a7716dc5c065ecc412/_conteudo_antigo/lib-GOA/GOA/dirmod1d.m
const weights = [
  0.00097112, -0.00102152, 0.00906965, 0.01404316, 0.09012,
  0.30171582, 0.99627084, 1.3690832, -2.99681171, 1.65463068,
  -0.59399277, 0.22329813, -0.10119309, 0.05186135, -0.02748647,
  0.01384932, -0.00599074, 0.00190463, -0.0003216,
];
export const schlumbergerFilter = weights.map((weight, i) => ({
  abscissa: 10 ** (-0.980685 + i * 0.20869),
  weight,
}));
