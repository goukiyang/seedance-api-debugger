// sd2 host bridge: images are chosen or uploaded through the site's shared
// library picker / uploader in the parent page, which replies with File objects.
const pending = new Map();
let seq = 0;

addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.source !== parent) return;
  const data = event.data;
  if (data?.type !== 'sd2-formlab-files') return;
  const request = pending.get(data.requestId);
  if (!request) return;
  pending.delete(data.requestId);
  if (data.error) request.reject(new Error(data.error));
  else {
    const files = Array.isArray(data.files) ? data.files : [];
    request.resolve(files.map((file, index) => ({
      file,
      assetId: typeof data.assetIds?.[index] === 'string' ? data.assetIds[index] : null,
    })));
  }
});

function ask(type, extra) {
  if (parent === window) return Promise.reject(new Error('请从站内「工具 → 形场 3D 拆件」打开后再添加图片'));
  const requestId = 'formlab-' + Date.now().toString(36) + '-' + ++seq;
  return new Promise((resolve, reject) => {
    pending.set(requestId, { resolve, reject });
    parent.postMessage({ type, requestId, ...extra }, location.origin);
  });
}

export const pickImageAssets = (multiple, purpose) => ask('sd2-formlab-pick', { multiple, purpose });
export const uploadImageAssets = (files) => ask('sd2-formlab-upload', { files });
export const pickImages = async (multiple, purpose) => (await pickImageAssets(multiple, purpose)).map(({ file }) => file);
export const uploadImages = async (files) => (await uploadImageAssets(files)).map(({ file }) => file);
