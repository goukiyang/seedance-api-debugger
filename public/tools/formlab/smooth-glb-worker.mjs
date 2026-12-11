import { smoothGlb } from './smooth-glb.mjs';

self.onmessage = ({ data }) => {
  try {
    const result = smoothGlb(data);
    self.postMessage(result, [result.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
