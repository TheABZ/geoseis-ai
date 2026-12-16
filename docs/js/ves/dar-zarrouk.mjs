import { validateModel } from './forward.mjs';

export function darZarrouk(model) {
  validateModel(model);
  return model.thicknesses.reduce(({ S, T }, h, i) => ({
    S: S + h / model.resistivities[i],
    T: T + h * model.resistivities[i],
  }), { S: 0, T: 0 });
}
