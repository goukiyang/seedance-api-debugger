import { clearExterior } from './image-tools.mjs';

function selectablePixels(source, guides) {
  const { w, h, color, allowed } = source;
  // Opaque white line art has selectable enclosed paper and an exterior page.
  const corners = [0, w - 1, (h - 1) * w, w * h - 1];
  if (
    !corners.every(
      (i) =>
        allowed[i] &&
        color[i * 4 + 3] === 255 &&
        Math.min(color[i * 4], color[i * 4 + 1], color[i * 4 + 2]) > 240,
    )
  )
    return allowed;
  if (color.some((v, i) => i % 4 === 3 && v < 250)) return allowed;
  const paper = { data: color.slice() };
  clearExterior(paper, w, h);
  return allowed.map((v, i) => Number(!!(v && (guides?.[i] || paper.data[i * 4 + 3]))));
}

// Join touching pixels across weak edges first. Local contrast sets each
// component's merge threshold. A known part boundary always separates neighbors.
export function partitionColors(source, guides, detail = 'whole') {
  const { w, h, color } = source,
    n = w * h,
    fine = detail === 'fine';
  const allowed = selectablePixels(source, guides);
  const parents = new Int32Array(n).fill(-1),
    limits = new Float32Array(n);
  const weights = new Uint8Array(n * 2).fill(255),
    ends = new Uint32Array(256);
  let visible = 0;
  function edge(i, j, index) {
    if (!allowed[j] || (guides && guides[i] !== guides[j])) return;
    let weight = 0;
    if (fine || !guides?.[i]) {
      const a = i * 4,
        b = j * 4;
      weight = Math.min(
        254,
        Math.max(
          Math.abs(color[a] - color[b]),
          Math.abs(color[a + 1] - color[b + 1]),
          Math.abs(color[a + 2] - color[b + 2]),
          Math.abs(color[a + 3] - color[b + 3]),
        ),
      );
    }
    weights[index] = weight;
    ends[weight]++;
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!allowed[i]) continue;
      visible++;
      if (x + 1 < w) edge(i, i + 1, i * 2);
      if (y + 1 < h) edge(i, i + w, i * 2 + 1);
    }
  for (let d = 1; d < 256; d++) ends[d] += ends[d - 1];
  const order = new Uint32Array(ends[254]),
    cursor = ends.slice();
  for (let e = weights.length - 1; e >= 0; e--) {
    if (weights[e] < 255) order[--cursor[weights[e]]] = e;
  }
  const scale = Math.max(0.35, Math.min(5, visible / 160000));
  const strength = (fine ? 150 : 520) * scale;
  const minimum = Math.max(3, Math.min(fine ? 100 : 550, Math.round(visible / (fine ? 6000 : 1000))));
  const floor = fine ? 3 : 7;
  limits.fill(strength + floor);
  function root(i) {
    while (parents[i] >= 0) {
      const p = parents[i];
      if (parents[p] >= 0) parents[i] = parents[p];
      i = p;
    }
    return i;
  }
  function join(a, b) {
    if (parents[a] > parents[b]) [a, b] = [b, a];
    parents[a] += parents[b];
    parents[b] = a;
    return a;
  }
  for (let pass = 0; pass < 2; pass++) {
    const maxContrast = pass ? (fine ? 30 : 48) : fine ? 65 : 90;
    for (let d = 0; d <= maxContrast; d++) {
      for (let k = cursor[d]; k < ends[d]; k++) {
        const code = order[k],
          i = code >>> 1;
        const a = root(i),
          b = root(i + (code & 1 ? w : 1));
        if (a === b) continue;
        if (pass ? Math.min(-parents[a], -parents[b]) >= minimum : d > Math.min(limits[a], limits[b]))
          continue;
        const merged = join(a, b);
        limits[merged] = Math.max(floor, d) + strength / -parents[merged];
      }
    }
  }
  const ids = new Uint32Array(n),
    labels = new Uint32Array(n);
  let count = 0;
  for (let i = 0; i < n; i++)
    if (allowed[i]) {
      const r = root(i);
      if (!ids[r]) ids[r] = ++count;
      labels[i] = ids[r];
    }
  const areas = new Uint32Array(count + 1),
    owners = new Uint32Array(count + 1);
  const bounds = new Uint16Array((count + 1) * 4);
  for (let i = 0; i < n; i++)
    if (labels[i]) {
      const id = labels[i],
        offset = id * 4,
        x = i % w,
        y = Math.floor(i / w);
      if (!areas[id]) {
        bounds[offset] = bounds[offset + 2] = x;
        bounds[offset + 1] = y;
        if (guides) owners[id] = guides[i];
      } else {
        bounds[offset] = Math.min(x, bounds[offset]);
        bounds[offset + 2] = Math.max(x, bounds[offset + 2]);
      }
      bounds[offset + 3] = y;
      areas[id]++;
    }
  return { w, h, count, labels, areas, owners, bounds };
}

// The pixel mask remains authoritative when switching between coarse and fine
// partitions or returning from the lasso. A partially selected block can be completed.
export function editColorRegion(map, previous, id, operation = 'toggle') {
  if (!id || id > map.count) return null;
  let selected = 0;
  if (previous) for (let i = 0; i < previous.length; i++) if (map.labels[i] === id) selected += previous[i];
  const add = operation === 'toggle' ? selected < map.areas[id] : operation === 'add';
  if (add ? selected === map.areas[id] : selected === 0) return null;
  const bits = previous?.slice() || new Uint8Array(map.labels.length);
  let owner = -1;
  for (let i = 0; i < bits.length; i++) {
    const label = map.labels[i];
    if (label === id) bits[i] = Number(add);
    if (bits[i]) {
      if (owner < 0) owner = map.owners[label];
      else if (owner !== map.owners[label]) owner = 0;
    }
  }
  return { bits, owner };
}
