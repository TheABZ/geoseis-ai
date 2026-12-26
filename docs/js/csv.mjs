import { darZarrouk } from './ves/dar-zarrouk.mjs';
import { forward } from './ves/forward.mjs';
import { logResidual, logRms } from './ves/inversion.mjs';
import { solveRays } from './seismic/rays.mjs';

// Only numeric fields go into the table. Empty cells indicate missing observations
// or arrivals that do not exist for the specified geometry.
function csv(metadata, header, rows) {
  return ['# ' + metadata, header, ...rows.map(row => row.join(',')), ''].join('\r\n');
}

export function vesCsv(model, { spacings, observed, uncertainty }) {
  const predicted = forward(model, spacings);
  const { S, T } = darZarrouk(model);
  const rms = observed ? logRms(predicted, observed, uncertainty) : 'N/A';
  return csv(
    `rho_ohm_m=[${model.resistivities.join(' ')}]; h_m=[${model.thicknesses.join(' ')}]; S=${S} S; T=${T} ohm*m^2; ${uncertainty ? 'Weighted ' : ''}Log RMS=${rms}`,
    'AB_half_m,observed_ohm_m,predicted_ohm_m,log10_residual' + (uncertainty ? ',uncertainty_pct' : ''),
    spacings.map((a, i) => [a, observed?.[i], predicted[i],
      observed ? logResidual(predicted[i], observed[i]) : null, ...(uncertainty ? [uncertainty[i]] : [])]),
  );
}

export function seismicCsv(model, offsets) {
  const { at, critical } = solveRays(model);
  const metrics = critical
    ? `i_c_deg=${critical.angle * 180 / Math.PI}; x_crit_m=${critical.distance}; x_cross_m=${critical.crossover}; t_i_ms=${critical.interceptTime * 1000}`
    : 'i_c_deg=N/A; x_crit_m=N/A; x_cross_m=N/A; t_i_ms=N/A';
  return csv(
    `v1_m_s=${model.v1}; v2_m_s=${model.v2}; h_m=${model.h}; spread_m=${model.spread}; ${metrics}`,
    'offset_m,t_direct_ms,t_reflected_ms,t_head_ms,first_arrival_ms',
    offsets.map(offset => {
      const arrivals = at(offset);
      return [offset, arrivals.direct.time * 1000, arrivals.reflected.time * 1000,
        arrivals.head ? arrivals.head.time * 1000 : null, arrivals[arrivals.first].time * 1000];
    }),
  );
}

export function pickCsv(model, { rows, rms }) {
  return csv(
    `v1_m_s=${model.v1}; v2_m_s=${model.v2}; h_m=${model.h}; RMS_ms=${rms}`,
    'offset_m,observed_ms,predicted_ms,residual_ms',
    rows.map(({ offset, observed, predicted, residual }) => [offset, observed, predicted, residual]),
  );
}
