import { FBXLoader, GLTFExporter, LoadingManager, MeshStandardMaterial } from "./vendor/fbx-preview.min.js";

const blankTexture = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aV0AAAAASUVORK5CYII=";

export async function fbxPreviewBlob(blob) {
  if (blob.size > 65_000_000) throw Error("FBX 预览支持 65 MB 以内的文件");
  const manager = new LoadingManager();
  const references = new Set();
  const files = new Promise((resolve) => { manager.onLoad = resolve; });
  manager.setURLModifier((url) => {
    if (url.startsWith("blob:")) {
      references.add(url);
      return url;
    }
    return url.startsWith("data:image/") ? url : blankTexture;
  });
  let model;
  const materials = new Map();
  try {
    // Keep the manager active even when the FBX has no embedded textures.
    manager.itemStart("formlab-fbx");
    try { model = new FBXLoader(manager).parse(await blob.arrayBuffer(), ""); }
    finally { manager.itemEnd("formlab-fbx"); }
    await files;
    const adapt = (source) => {
      if (source.isMeshStandardMaterial || source.isMeshBasicMaterial) return source;
      if (!materials.has(source)) {
        materials.set(source, new MeshStandardMaterial({
          name: source.name, color: source.color, map: source.map, normalMap: source.normalMap,
          bumpMap: source.bumpMap, emissive: source.emissive, emissiveMap: source.emissiveMap,
          opacity: source.opacity, transparent: source.transparent, alphaMap: source.alphaMap,
          side: source.side, metalness: 0, roughness: 0.8,
        }));
      }
      return materials.get(source);
    };
    model.traverse((node) => {
      if (node.isMesh) node.material = Array.isArray(node.material) ? node.material.map(adapt) : adapt(node.material);
    });
    const data = await new GLTFExporter().parseAsync(model, {
      binary: true, maxTextureSize: 4096, animations: model.animations || [],
    });
    return new Blob([data], { type: "model/gltf-binary" });
  } finally {
    for (const url of references) URL.revokeObjectURL(url);
    for (const material of materials.values()) material.dispose();
  }
}
