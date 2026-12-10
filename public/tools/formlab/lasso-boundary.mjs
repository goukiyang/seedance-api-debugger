// A signed distance to the actual stroke keeps a nearby object outside the
// search even if it lies inside the lasso's rectangular bounding box.
export function lassoWindow(box, rough, outer, inner) {
  const { w, h } = box,
    n = w * h;
  const distance = new Float32Array(n);
  let area = 0,
    depth = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        v = rough[i];
      area += v;
      const right = x + 1 < w ? rough[i + 1] : 0,
        left = x ? rough[i - 1] : 0;
      const up = y ? rough[i - w] : 0,
        down = y + 1 < h ? rough[i + w] : 0;
      distance[i] = v !== left || v !== right || v !== up || v !== down ? 0.5 : w + h;
    }
  for (const step of [1, -1])
    for (let k = 0; k < n; k++) {
      const i = step === 1 ? k : n - 1 - k,
        x = i % w,
        j = i - step * w;
      const hasSide = step === 1 ? x > 0 : x + 1 < w;
      let v = distance[i];
      if (hasSide) v = Math.min(v, distance[i - step] + 1);
      if (j >= 0 && j < n) {
        v = Math.min(v, distance[j] + 1);
        if (hasSide) v = Math.min(v, distance[j - step] + Math.SQRT2);
        if (step === 1 ? x + 1 < w : x > 0) v = Math.min(v, distance[j + step] + Math.SQRT2);
      }
      distance[i] = v;
    }
  for (let i = 0; i < n; i++) {
    if (rough[i]) depth = Math.max(depth, distance[i]);
    else distance[i] = -distance[i];
  }
  return {
    ...box,
    rough,
    area,
    distance,
    outer: Math.min(outer, Math.max(2, depth * 0.55)),
    inner: Math.min(inner, Math.max(0.5, depth * 0.68)),
  };
}

export function pixelDifference(color, a, b) {
  a *= 4;
  b *= 4;
  const r = Math.abs(color[a] - color[b]),
    g = Math.abs(color[a + 1] - color[b + 1]),
    blue = Math.abs(color[a + 2] - color[b + 2]);
  return Math.max(Math.abs(color[a + 3] - color[b + 3]), (r + g + blue + Math.max(r, g, blue)) / 4);
}

function colorBin(color, i) {
  return ((color[i * 4] >> 4) << 8) | ((color[i * 4 + 1] >> 4) << 4) | (color[i * 4 + 2] >> 4);
}
function smoothHistogram(hist) {
  for (const stride of [1, 16, 256]) {
    const previous = hist.slice();
    for (let k = 0; k < hist.length; k++) {
      const channel = Math.floor(k / stride) % 16;
      hist[k] =
        0.6 * previous[k] +
        0.2 * (previous[channel ? k - stride : k] + previous[channel < 15 ? k + stride : k]);
    }
  }
}
function appearanceOdds(s, win) {
  const fg = new Float32Array(4096),
    bg = new Float32Array(4096);
  let positives = 0,
    negatives = 0;
  for (let y = 0; y < win.h; y++)
    for (let x = 0; x < win.w; x++) {
      const i = y * win.w + x,
        j = (win.y + y) * s.w + win.x + x,
        d = win.distance[i];
      if (!s.allowed[j]) continue;
      const bin = colorBin(s.color, j);
      if (d >= win.inner * 0.9) {
        fg[bin]++;
        positives++;
      } else if (d <= -win.outer * 0.65) {
        bg[bin]++;
        negatives++;
      }
    }
  const odds = new Float32Array(4096);
  if (!positives || !negatives) return { odds, separation: 0 };
  const fgSmooth = fg.slice(),
    bgSmooth = bg.slice();
  smoothHistogram(fgSmooth);
  smoothHistogram(bgSmooth);
  let separation = 0;
  for (let k = 0; k < odds.length; k++) {
    const logRatio = Math.log((fgSmooth[k] / positives + 0.0004) / (bgSmooth[k] / negatives + 0.0004));
    odds[k] = Math.max(-3, Math.min(3, logRatio));
    separation += ((fg[k] / positives - bg[k] / negatives) * odds[k]) / 2;
  }
  return { odds, separation };
}

// Local paths distinguish a dark slot outside the stroke from a similarly
// colored housing inside it. These costs supplement the overall color model.
function localEvidence(s, win) {
  const { w, h } = win,
    n = w * h,
    fg = new Float32Array(n),
    bg = new Float32Array(n);
  const horizontal = new Uint16Array(n),
    vertical = new Uint16Array(n);
  const cost = (a, b) => 1 + Math.min(3000, Math.round(pixelDifference(s.color, a, b) ** 2));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        j = (win.y + y) * s.w + win.x + x;
      fg[i] = s.allowed[j] && win.distance[i] >= win.inner ? 0 : 1e7;
      bg[i] = !s.allowed[j] || win.distance[i] < -win.outer ? 0 : 1e7;
      if (x) horizontal[i] = cost(j, j - 1);
      if (y) vertical[i] = cost(j, j - s.w);
    }
  for (let pass = 0; pass < 3; pass++)
    for (const step of [1, -1])
      for (let k = 0; k < n; k++) {
        const i = step === 1 ? k : n - 1 - k,
          x = i % w,
          side = i - step,
          up = i - step * w;
        if (step === 1 ? x > 0 : x + 1 < w) {
          const d = horizontal[Math.max(i, side)];
          fg[i] = Math.min(fg[i], fg[side] + d);
          bg[i] = Math.min(bg[i], bg[side] + d);
        }
        if (up >= 0 && up < n) {
          const d = vertical[Math.max(i, up)];
          fg[i] = Math.min(fg[i], fg[up] + d);
          bg[i] = Math.min(bg[i], bg[up] + d);
        }
      }
  for (let i = 0; i < n; i++) fg[i] = (bg[i] - fg[i]) / (bg[i] + fg[i] + 5);
  return fg;
}

// Integer residual capacities and an iterative blocking flow keep long or
// intricate contours off the JS call stack. Node zero is the foreground terminal.
class BoundaryGraph {
  constructor(nodes) {
    this.sink = nodes + 1;
    this.head = new Int32Array(nodes + 2).fill(-1);
    const edges = nodes * 10;
    this.to = new Int32Array(edges);
    this.next = new Int32Array(edges);
    this.cap = new Int32Array(edges);
    this.used = 0;
  }
  link(a, b, forward, backward) {
    const e = this.used;
    this.used += 2;
    this.to[e] = b;
    this.cap[e] = forward;
    this.next[e] = this.head[a];
    this.head[a] = e;
    this.to[e + 1] = a;
    this.cap[e + 1] = backward;
    this.next[e + 1] = this.head[b];
    this.head[b] = e + 1;
  }
  cut() {
    const { head, to, next, cap, sink } = this;
    const level = new Int32Array(head.length),
      queue = new Int32Array(head.length);
    const cursor = new Int32Array(head.length),
      path = new Int32Array(head.length);
    while (true) {
      level.fill(-1);
      level[0] = 0;
      queue[0] = 0;
      let tail = 1;
      for (let i = 0; i < tail; i++) {
        const u = queue[i];
        for (let e = head[u]; e >= 0; e = next[e])
          if (cap[e] > 0 && level[to[e]] < 0) {
            level[to[e]] = level[u] + 1;
            queue[tail++] = to[e];
          }
      }
      if (level[sink] < 0) return level;
      cursor.set(head);
      let u = 0,
        depth = 0;
      while (true) {
        if (u === sink) {
          let amount = Infinity,
            first = 0;
          for (let k = 0; k < depth; k++)
            if (cap[path[k]] < amount) {
              amount = cap[path[k]];
              first = k;
            }
          for (let k = 0; k < depth; k++) {
            cap[path[k]] -= amount;
            cap[path[k] ^ 1] += amount;
          }
          depth = first;
          u = to[path[first] ^ 1];
          cursor[u] = next[path[first]];
          continue;
        }
        let e = cursor[u];
        while (e >= 0 && (!cap[e] || level[to[e]] !== level[u] + 1)) e = next[e];
        cursor[u] = e;
        if (e >= 0) {
          path[depth++] = e;
          u = to[e];
          continue;
        }
        level[u] = -1;
        if (!depth) break;
        e = path[--depth];
        u = to[e ^ 1];
        cursor[u] = next[e];
      }
    }
  }
}
const neighbors = [
  [-1, 0, 1],
  [1, 0, 1],
  [0, -1, 1],
  [0, 1, 1],
  [-1, -1, 0.65],
  [1, -1, 0.65],
  [-1, 1, 0.65],
  [1, 1, 0.65],
];
const maxNodes = 60000;
function solveScale(s, win, model, step, coarse) {
  const w = Math.ceil(win.w / step),
    h = Math.ceil(win.h / step),
    n = w * h;
  const labels = new Uint8Array(n),
    ids = new Int32Array(n),
    pixels = new Int32Array(n);
  const unary = new Float32Array(n);
  let count = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        sx = Math.min(win.w - 1, x * step + (step >> 1)),
        sy = Math.min(win.h - 1, y * step + (step >> 1));
      const j = (win.y + sy) * s.w + win.x + sx,
        d = win.distance[sy * win.w + sx];
      pixels[i] = j;
      if (!s.allowed[j] || d < -win.outer) continue;
      if (d >= win.inner) {
        labels[i] = 1;
        continue;
      }
      const position = d / (d > 0 ? win.inner : win.outer);
      const at = sy * win.w + sx,
        boundary = model.guide?.[at] ? 1 : -1;
      unary[i] =
        (position > 0 ? 1.05 : 2.3) * position +
        0.86 * model.odds[colorBin(s.color, j)] +
        model.guideWeight * boundary +
        (model.local?.[at] || 0) * model.localWeight;
      labels[i] = Number(d > 0);
      if (coarse) {
        const px = x >> 1,
          py = y >> 1,
          p = py * coarse.w + px,
          v = coarse.labels[p];
        labels[i] = v;
        // Revisit the coarse boundary at full resolution. Hard stroke seeds
        // and real transparent openings above always take priority.
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = px + dx,
              yy = py + dy;
            if (
              xx >= 0 &&
              yy >= 0 &&
              xx < coarse.w &&
              yy < coarse.h &&
              coarse.labels[yy * coarse.w + xx] !== v
            ) {
              near = true;
              break;
            }
          }
        if (!near) continue;
      }
      ids[i] = ++count;
    }
  if (!count || count > maxNodes) return { w, h, labels };
  const graph = new BoundaryGraph(count);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        id = ids[i];
      if (!id) continue;
      let bias = unary[i] * step;
      for (const [dx, dy, length] of neighbors) {
        const xx = x + dx,
          yy = y + dy;
        if (xx < 0 || xx >= w || yy < 0 || yy >= h) continue;
        const q = yy * w + xx,
          other = ids[q];
        if (other >= id) continue;
        const diff = pixelDifference(s.color, pixels[i], pixels[q]);
        const weight = length * (0.18 + 7 / (1 + (diff / 13) ** 2));
        if (other) {
          const capacity = Math.max(1, Math.round(weight * 32));
          graph.link(id, other, capacity, capacity);
        } else bias += labels[q] ? weight : -weight;
      }
      const cost = Math.round(32 * Math.abs(bias));
      if (cost) {
        if (bias > 0) graph.link(0, id, cost, 0);
        else graph.link(id, graph.sink, cost, 0);
      }
    }
  const reachable = graph.cut();
  for (let i = 0; i < n; i++) if (ids[i]) labels[i] = Number(reachable[ids[i]] >= 0);
  return { w, h, labels };
}

function mapToImage(s, win, local) {
  const full = new Uint8Array(s.w * s.h);
  for (let y = 0; y < win.h; y++)
    full.set(local.subarray(y * win.w, (y + 1) * win.w), (win.y + y) * s.w + win.x);
  return full;
}
function cleanIslands(s, win, local) {
  const { w, h, rough, distance } = win,
    seen = new Uint8Array(local.length),
    queue = new Int32Array(local.length);
  const tiny = Math.max(2, Math.min(14, Math.round(win.area * 0.0006)));
  for (let start = 0; start < local.length; start++) {
    if (seen[start]) continue;
    const on = local[start];
    let tail = 1,
      hits = 0,
      deepest = -Infinity,
      open = false,
      edgeSum = 0,
      edges = 0;
    seen[start] = 1;
    queue[0] = start;
    for (let head = 0; head < tail; head++) {
      const i = queue[head],
        x = i % w,
        y = Math.floor(i / w),
        j = (win.y + y) * s.w + win.x + x;
      hits += rough[i];
      deepest = Math.max(deepest, distance[i]);
      if (!on && (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !s.allowed[j] || !rough[i]))
        open = true;
      const visit = (q, jj) => {
        if (local[q] !== on) {
          if (!open && tail <= tiny) {
            edgeSum += pixelDifference(s.color, j, jj);
            edges++;
          }
          return;
        }
        if (!seen[q]) {
          seen[q] = 1;
          queue[tail++] = q;
        }
      };
      if (x) visit(i - 1, j - 1);
      if (x + 1 < w) visit(i + 1, j + 1);
      if (y) visit(i - w, j - s.w);
      if (y + 1 < h) visit(i + w, j + s.w);
    }
    const weakEdge = edgeSum / Math.max(1, edges) < 22;
    const speck = tail <= tiny && tail * 20 < win.area && weakEdge;
    const flip = on ? !hits || (hits < tail * 0.42 && deepest < 2) || speck : !open && speck;
    if (flip) for (let k = 0; k < tail; k++) local[queue[k]] = on ? 0 : 1;
  }
  return mapToImage(s, win, local);
}
function respectAssembly(s, win, labels, support) {
  let seeds = 0,
    inside = 0,
    selected = 0,
    agreed = 0;
  for (let i = 0; i < labels.length; i++) {
    const j = (win.y + Math.floor(i / win.w)) * s.w + win.x + (i % win.w);
    if (win.distance[i] >= win.inner && s.allowed[j]) {
      seeds++;
      inside += support[j];
    }
    if (labels[i]) {
      selected++;
      agreed += support[j];
    }
  }
  // An enclosing assembly can veto spill onto its neighbor, but cannot add
  // anything to a subpart or override an expressly encircled interior.
  if (!seeds || inside < seeds * 0.96 || agreed < selected * 0.9) return;
  for (let i = 0; i < labels.length; i++)
    if (labels[i] && win.distance[i] < win.inner) {
      const j = (win.y + Math.floor(i / win.w)) * s.w + win.x + (i % win.w);
      labels[i] &= support[j];
    }
}
export function fitLassoBoundary(s, win, guide, texture = 0, support = null) {
  const model = appearanceOdds(s, win);
  // When the inner and outer samples are visually distinct, trust the pixel
  // evidence. A mixed-material or heavily textured subject benefits from the
  // continuous traced contour instead of breaking at its internal markings.
  const ambiguous = Math.max(0, Math.min(1, (2.8 - model.separation) / 0.8));
  model.guide = guide;
  model.guideWeight = guide ? 0.12 + ambiguous * (1.6 + Math.min(2, texture * 5)) : 0;
  model.local = win.w * win.h <= 400000 ? localEvidence(s, win) : null;
  model.localWeight = 0.45 + ambiguous * 1.0;
  let uncertain = 0;
  for (const d of win.distance) if (d < win.inner && d >= -win.outer) uncertain++;
  let step = 1;
  while (uncertain / (step * step) > maxNodes * 0.8) step *= 2;
  let cut;
  for (; step >= 1; step /= 2) cut = solveScale(s, win, model, step, cut);
  if (support) respectAssembly(s, win, cut.labels, support);
  return cleanIslands(s, win, cut.labels);
}

// Bridge a short, capped notch only when its banks and intervening pixels
// have consistent source color. A slit with its own edge stays open.
function mendNotches(s, win, local) {
  const reach = Math.max(2, Math.min(8, Math.round(Math.sqrt(win.area) * 0.03)));
  for (const vertical of [false, true]) {
    const rows = vertical ? win.w : win.h,
      cols = vertical ? win.h : win.w;
    const along = vertical ? win.w : 1,
      across = vertical ? 1 : win.w;
    const imageStep = vertical ? s.w : 1;
    for (let row = 0; row < rows; row++) {
      const start = vertical ? row : row * win.w;
      const imageStart = (win.y + (vertical ? 0 : row)) * s.w + win.x + (vertical ? row : 0);
      let bank = -1;
      for (let col = 0; col < cols; col++) {
        if (!local[start + col * along]) continue;
        const gap = col - bank - 1;
        if (bank >= 0 && gap > 0 && gap <= reach) {
          const mid = start + Math.floor((bank + col) / 2) * along;
          let cap = false;
          for (let d = 1; d <= reach && !cap; d++) {
            cap = (row >= d && local[mid - across * d]) || (row + d < rows && local[mid + across * d]);
          }
          const anchor = imageStart + bank * imageStep;
          let sameSurface = cap;
          for (let k = bank + 1; k <= col && sameSurface; k++) {
            const j = imageStart + k * imageStep;
            sameSurface =
              s.allowed[j] && win.rough[start + k * along] && pixelDifference(s.color, anchor, j) < 18;
          }
          if (sameSurface) for (let k = bank + 1; k < col; k++) local[start + k * along] = 1;
        }
        bank = col;
      }
    }
  }
}

// A semantic label can cover an entire assembly while the gesture refers to
// its cover alone. Reject such proposals so the user's seam can be fitted locally.
export function constrainCandidate(s, win, bits, area, overlap) {
  if (!area || overlap < area * 0.6) return null;
  const local = new Uint8Array(win.w * win.h);
  let within = 0;
  for (let y = 0; y < win.h; y++)
    for (let x = 0; x < win.w; x++) {
      const i = y * win.w + x;
      if (win.distance[i] >= -win.outer && bits[(win.y + y) * s.w + win.x + x]) {
        local[i] = 1;
        within++;
      }
    }
  if (area - within > Math.max(3, area * 0.002)) return null;
  mendNotches(s, win, local);
  return cleanIslands(s, win, local);
}
