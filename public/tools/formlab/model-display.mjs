import {
  Material,
  MeshBasicMaterial,
  MeshStandardMaterial,
  nativePbrMaterials,
  viewerScene,
  CanvasTexture, BufferGeometry, BufferAttribute, LineSegments, LineBasicMaterial, DirectionalLight,
} from "./vendor/model-viewer.min.js";
import { assemblyGroupName } from "./assembly-glb.mjs";

function alphaSettings(source) {
  return {
    side: source.side,
    opacity: source.opacity,
    alphaTest: source.alphaTest,
    alphaMap: source.alphaMap,
    transparent: source.transparent,
    depthWrite: source.depthWrite,
  };
}

function normals(source) {
  // The pinned Three.js renderer bundles its view-space normal shader but tree-shakes
  // the material class. Use the same shader and uniform path with the source's maps.
  return Object.assign(new Material(), alphaSettings(source), {
    type: "MeshNormalMaterial",
    isMeshNormalMaterial: true,
    toneMapped: false,
    map: source.map,
    normalMap: source.normalMap,
    normalMapType: source.normalMapType,
    normalScale: source.normalScale,
    bumpMap: source.bumpMap,
    bumpScale: source.bumpScale,
    displacementMap: source.displacementMap,
    displacementScale: source.displacementScale,
    displacementBias: source.displacementBias,
    flatShading: source.flatShading,
    onBeforeCompile(shader) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <uv_pars_fragment>",
          "#include <uv_pars_fragment>\n#include <map_pars_fragment>\n#include <alphamap_pars_fragment>\n#include <alphatest_pars_fragment>",
        )
        .replace(
          "#include <normal_fragment_begin>",
          "#include <map_fragment>\n#include <alphamap_fragment>\n#include <alphatest_fragment>\n#include <normal_fragment_begin>",
        );
    },
  });
}

function white(source) {
  const material = new MeshStandardMaterial({
    ...alphaSettings(source),
    color: 0xe4e6e8,
    roughness: 0.82,
    map: source.alphaTest || source.transparent ? source.map : null,
  });
  material.onBeforeCompile = (shader) => {
    // Keep the source's alpha cutout while removing RGB information.
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      "#ifdef USE_MAP\n diffuseColor.a *= texture2D( map, vMapUv ).a;\n#endif",
    );
  };
  return material;
}

function scalar(source, channel) {
  const rough = channel === "roughness";
  const map = rough ? source.roughnessMap : source.metalnessMap;
  const material = new MeshBasicMaterial({ ...alphaSettings(source), map, toneMapped: false });
  const factor = { value: 1 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.channelFactor = factor;
    shader.fragmentShader = "uniform float channelFactor;\n" + shader.fragmentShader.replace(
      "#include <map_fragment>", map
        ? "diffuseColor.rgb = vec3(texture2D(map, vMapUv)." + (rough ? "g" : "b") + " * channelFactor);"
        : "diffuseColor.rgb = vec3(channelFactor);",
    );
  };
  material.customProgramCacheKey = () => channel;
  material.userData.factor = factor;
  return material;
}

function checkerTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.font = "10px sans-serif";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    ctx.fillStyle = (x + y) % 2 ? "#283747" : "#dce5ed";
    ctx.fillRect(x * 32, y * 32, 32, 32);
    ctx.fillStyle = (x + y) % 2 ? "#f4f8fd" : "#243343";
    ctx.fillText(String.fromCharCode(65 + y) + (x + 1), x * 32 + 6, y * 32 + 15);
  }
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  return texture;
}

export function createModelDisplay(viewer, components = []) {
  const scene = viewerScene(viewer);
  const layers = components.map((part, index) => {
    const name = typeof part.nodeName === "string" ? part.nodeName : assemblyGroupName(index);
    return scene.model?.getObjectByName(name);
  });
  const meshes = new Map();
  scene.model?.traverse((mesh) => {
    if (mesh.isMesh) meshes.set(mesh, mesh.material);
  });
  const variants = new Map();
  const changedMaterials = new Set();
  const edges = [];
  const wire = new MeshBasicMaterial({ color: 0x171717, wireframe: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  let sphere, sphereMesh, sphereOriginal, checker, grid, light;

  function displayMaterial(source, mode) {
    if (mode === "pbr" && source.isMeshStandardMaterial) return source;
    if (!variants.has(source)) variants.set(source, new Map());
    const byMode = variants.get(source);
    if (!byMode.has(mode)) {
      const material = {
        normal: () => normals(source),
        white: () => white(source),
        unlit: () =>
          new MeshBasicMaterial({
            ...alphaSettings(source),
            map: source.map,
            vertexColors: source.vertexColors,
            toneMapped: false,
          }),
        pbr: () =>
          new MeshStandardMaterial({
            ...alphaSettings(source),
            map: source.map,
            vertexColors: source.vertexColors,
          }),
        roughness: () => scalar(source, "roughness"),
        metalness: () => scalar(source, "metalness"),
        checker: () => new MeshBasicMaterial({ ...alphaSettings(source),
          map: checker ??= checkerTexture(), toneMapped: false }),
      }[mode]();
      byMode.set(mode, material);
      changedMaterials.add(material);
    }
    const material = byMode.get(mode);
    if (mode === "unlit" || mode === "pbr") {
      if (source.color) material.color.copy(source.color);
      material.opacity = source.opacity;
    }
    if (mode === "pbr") {
      material.roughness = source.roughness ?? 1;
      material.metalness = source.metalness ?? 0;
    }
    if (mode === "roughness" || mode === "metalness")
      material.userData.factor.value = source[mode] ?? (mode === "roughness" ? 1 : 0);
    return material;
  }

  return {
    showLayers(isolated, hidden) {
      layers.forEach((part, i) => {
        if (part) part.visible = isolated === null ? !hidden.has(i) : i === isolated;
      });
      scene.queueShadowRender();
      scene.queueRender();
    },
    setSphere(el) {
      sphere = viewerScene(el);
      sphere.model?.traverse((mesh) => {
        if (mesh.isMesh) sphereMesh = mesh;
      });
      sphereOriginal = sphereMesh?.material;
    },
    meshes: () => [...meshes.entries()].filter(([mesh]) => {
      for (let node = mesh; node; node = node.parent) if (!node.visible) return false;
      return true;
    }),
    nativeMaterial: (pbr) => pbr && nativePbrMaterials(pbr)?.values().next().value,
    update(mode, lighting, pbr) {
      const style = mode === "texture" ? lighting : mode === "albedo" ? "unlit" : mode;
      for (const [mesh, source] of meshes) {
        mesh.material = Array.isArray(source)
          ? source.map((material) => displayMaterial(material, style))
          : displayMaterial(source, style);
      }
      scene.queueRender();
      if (sphereMesh) {
        const material = pbr && nativePbrMaterials(pbr)?.values().next().value;
        sphereMesh.material = material
          ? displayMaterial(material, lighting)
          : sphereOriginal;
        sphere.queueRender();
      }
    },
    settings({ grid: gridOn, wire: wireOn, wireColor, light: amount, lightColor, ambient, skyExposure, skyAngle }) {
      if (wireOn && !edges.length) for (const mesh of meshes.keys()) {
        const overlay = mesh.clone(false);
        overlay.material = wire;
        overlay.position.set(0, 0, 0);
        overlay.quaternion.identity();
        overlay.scale.setScalar(1);
        overlay.matrixAutoUpdate = true;
        overlay.castShadow = overlay.receiveShadow = false;
        overlay.renderOrder = 1;
        mesh.add(overlay);
        edges.push(overlay);
      }
      wire.color.set(wireColor);
      for (const overlay of edges) {
        overlay.visible = wireOn;
        if (overlay.parent?.morphTargetInfluences)
          overlay.morphTargetInfluences = overlay.parent.morphTargetInfluences;
      }
      if (gridOn && !grid) {
        const size = viewer.getDimensions(), extent = Math.max(size.x, size.z, size.y, 0.01) * 0.7;
        const center = viewer.getBoundingBoxCenter();
        const y = center.y - size.y / 2 - extent * 0.003, lines = [];
        for (let i = 0; i <= 20; i++) {
          const k = -extent + 2 * extent * i / 20;
          lines.push(center.x + k, y, center.z - extent, center.x + k, y, center.z + extent,
            center.x - extent, y, center.z + k, center.x + extent, y, center.z + k);
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(new Float32Array(lines), 3));
        grid = new LineSegments(geometry, new LineBasicMaterial({ color: 0x8d9eaa, transparent: true, opacity: 0.48 }));
        scene.target.add(grid);
      }
      if (grid) grid.visible = gridOn;
      if (!light) {
        light = new DirectionalLight();
        light.position.set(3, 5, 4);
        scene.add(light, light.target);
      }
      light.intensity = amount;
      light.color.set(lightColor);
      scene.environmentIntensity = ambient;
      scene.backgroundIntensity = skyExposure;
      scene.backgroundRotation.y = scene.environmentRotation.y = skyAngle * Math.PI / 180;
      scene.queueRender();
    },
    dispose() {
      for (const [mesh, source] of meshes) mesh.material = source;
      if (sphereMesh) sphereMesh.material = sphereOriginal;
      for (const material of changedMaterials) material.dispose();
      checker?.dispose();
      for (const overlay of edges) overlay.removeFromParent();
      wire.dispose();
      if (grid) {
        grid.removeFromParent();
        grid.geometry.dispose();
        grid.material.dispose();
      }
      if (light) scene.remove(light, light.target);
    },
  };
}
