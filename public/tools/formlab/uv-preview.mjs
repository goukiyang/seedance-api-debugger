export const checkerSizes = [64, 48, 40, 32, 26, 20, 16, 12, 8];
export const defaultCheckerSize = 5;
export const checkerCells = size => checkerSizes[size - 1] ?? checkerSizes[defaultCheckerSize - 1];

export function createUvChecker() {
  let pattern;
  return (size) => {
    const cells = checkerCells(size);
    if (pattern?.cells === cells) return pattern;
    const canvas = pattern?.canvas ?? document.createElement("canvas");
    const edge = canvas.width = canvas.height = 1024;
    const context = canvas.getContext("2d");
    const boundaries = Array.from({ length: cells + 1 }, (_, i) => Math.round(i * edge / cells));
    context.fillStyle = "#c7c7c7";
    context.fillRect(0, 0, edge, edge);
    context.fillStyle = "#969696";
    for (let row = 0; row < cells; row++) {
      for (let col = row % 2; col < cells; col += 2) {
        context.fillRect(boundaries[col], boundaries[row],
          boundaries[col + 1] - boundaries[col], boundaries[row + 1] - boundaries[row]);
      }
    }
    context.fillStyle = "#646464a6";
    for (let guide = 0; guide < edge; guide += edge / 4) {
      context.fillRect(guide, 0, 1, edge);
      context.fillRect(0, guide, edge, 1);
    }
    pattern = { canvas, cells };
    return pattern;
  };
}

export function setupUvPreview(canvas) {
  const context = canvas.getContext("2d");
  const map = document.createElement("canvas");
  const layout = map.getContext("2d");
  const size = map.width = map.height = 768;
  let zoom = 1, x = 0, y = 0, drag, hasMap = false;

  function render() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (!hasMap) return;
    const edge = Math.max(16, Math.min(width, height) - 52) * zoom;
    context.drawImage(map, (width - edge) / 2 + x, (height - edge) / 2 + y, edge, edge);
  }
  const observer = new ResizeObserver(render);
  observer.observe(canvas);
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    const next = Math.min(12, Math.max(0.4, zoom * Math.exp(-event.deltaY * 0.002)));
    const rect = canvas.getBoundingClientRect();
    const dx = event.clientX - rect.left - rect.width / 2, dy = event.clientY - rect.top - rect.height / 2;
    x = dx + (x - dx) * next / zoom;
    y = dy + (y - dy) * next / zoom;
    zoom = next;
    render();
  }, { passive: false });
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    drag = [event.pointerId, event.clientX - x, event.clientY - y];
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (drag?.[0] !== event.pointerId) return;
    x = event.clientX - drag[1];
    y = event.clientY - drag[2];
    render();
  });
  canvas.addEventListener("lostpointercapture", () => { drag = null; });
  canvas.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[event.key];
    if (!step && event.key !== "+" && event.key !== "-" && event.key !== "=") return;
    event.preventDefault();
    if (step) { x += step[0]; y += step[1]; }
    else zoom = Math.min(12, Math.max(0.4, zoom * (event.key === "-" ? 0.83 : 1.2)));
    render();
  });
  return {
    dispose: () => observer.disconnect(),
    export: (callback) => map.toBlob(callback),
    reset() { zoom = 1; x = y = 0; render(); },
    set(meshes, mode, selected, overlay, checker) {
      const list = meshes.filter(([mesh]) => mesh.geometry.getAttribute("uv"));
      hasMap = !!list.length;
      if (!hasMap) { render(); return { available: false }; }
      const channel = { normal: "normalMap", roughness: "roughnessMap", metalness: "metalnessMap" }[mode] || "map";
      const materials = list.flatMap(([, material]) => Array.isArray(material) ? material : [material]);
      const material = materials.includes(selected) ? selected : materials.find((mat) => mat[channel]) || materials[0];
      const texture = material?.[channel];
      for (let row = 0; row < 16; row++) for (let col = 0; col < 16; col++) {
        layout.fillStyle = (row + col) % 2 ? "#263241" : "#b5c3cd";
        layout.fillRect(col * size / 16, row * size / 16, size / 16, size / 16);
      }
      if (checker) layout.drawImage(checker.canvas, 0, 0, size, size);
      let hasTexture = false;
      if (!checker && !["white", "checker"].includes(mode) && texture?.image) {
        try {
          layout.save();
          if (texture.flipY) { layout.translate(0, size); layout.scale(1, -1); }
          layout.drawImage(texture.image, 0, 0, size, size);
          hasTexture = true;
        } catch { /* compressed maps still have inspectable UV geometry */ }
        finally { layout.restore(); }
      }
      if (hasTexture && (mode === "roughness" || mode === "metalness")) {
        const pixels = layout.getImageData(0, 0, size, size), channelIndex = mode === "roughness" ? 1 : 2;
        const factor = material[mode] ?? 1;
        for (let i = 0; i < pixels.data.length; i += 4) {
          const value = pixels.data[i + channelIndex] * factor;
          pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
        }
        layout.putImageData(pixels, 0, 0);
      }
      let sampled = false;
      if (overlay || !hasTexture) {
        const triangles = list.reduce((sum, [mesh]) => sum +
          Math.floor((mesh.geometry.index?.count ?? mesh.geometry.getAttribute("uv").count) / 3), 0);
        const stride = Math.max(1, Math.ceil(triangles / 38000));
        sampled = stride > 1;
        layout.beginPath();
        for (const [mesh, source] of list) {
          const g = mesh.geometry, uv = g.getAttribute("uv"), index = g.index;
          const groups = g.groups.length && Array.isArray(source) ? g.groups :
            [{ start: 0, count: index?.count ?? uv.count, materialIndex: 0 }];
          for (const group of groups) {
            const used = Array.isArray(source) ? source[group.materialIndex] : source;
            if (selected && materials.includes(selected) && used !== material) continue;
            for (let i = group.start, end = group.start + group.count; i + 2 < end; i += stride * 3) {
              for (let offset = 0; offset < 3; offset++) {
                const point = index ? index.getX(i + offset) : i + offset;
                const u = uv.getX(point) * size, v = uv.getY(point) * size;
                if (offset === 0) layout.moveTo(u, v); else layout.lineTo(u, v);
              }
              layout.closePath();
            }
          }
        }
        layout.strokeStyle = hasTexture ? "#c2f5e999" : "#80e7d6bb";
        layout.lineWidth = 0.55;
        layout.stroke();
      }
      render();
      return { available: true, sampled, texture: hasTexture };
    },
  };
}
