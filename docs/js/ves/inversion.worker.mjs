import { compareFits } from './analysis.mjs';

self.onmessage = event => {
  try {
    const fits = compareFits(event.data, (index, iteration, score) => {
      self.postMessage({ type: 'progress', index, iteration, score });
    });
    self.postMessage({ type: 'result', fits });
  } catch (error) {
    self.postMessage({ type: 'error', message: error.message });
  }
};
