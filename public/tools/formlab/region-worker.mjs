import { partitionColors } from './color-regions.mjs';

self.onmessage = ({ data }) => {
  const map = partitionColors(data.source, data.guides, data.detail);
  self.postMessage(map, [map.labels.buffer, map.areas.buffer, map.owners.buffer, map.bounds.buffer]);
};
