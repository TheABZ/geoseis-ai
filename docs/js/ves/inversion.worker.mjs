import { invert } from './inversion.mjs';

self.onmessage = event => {
  try {
    const result = invert(event.data, (iteration, rms) => {
      self.postMessage({ type: 'progress', iteration, rms });
    });
    self.postMessage({ type: 'result', result });
  } catch (error) {
    self.postMessage({ type: 'error', message: error.message });
  }
};
