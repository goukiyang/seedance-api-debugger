const chunkSize = 4 * 1024 * 1024;

// Keep credentials and task ownership checks in the caller's existing request path.
export async function downloadGlb(fetchRange) {
  let file, etag;
  let start = 0;
  do {
    const { bytes, total, tag } = await readChunk(fetchRange, start);
    if (!file) {
      file = new Uint8Array(total);
      etag = tag;
    } else if (total !== file.length || tag !== etag) {
      throw Error('下载期间模型版本发生变化，请重新查询原任务。');
    }
    file.set(bytes, start);
    start += bytes.length;
  } while (start < file.length);

  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', file));
  const sha = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  if ('"' + sha + '"' !== etag) throw Error('模型文件校验失败，请重新查询原任务。');
  return new Blob([file], { type: 'model/gltf-binary' });
}

async function readChunk(fetchRange, start) {
  const end = start + chunkSize - 1;
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetchRange('bytes=' + start + '-' + end);
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        const message = data?.error?.message || '模型下载失败（HTTP ' + response.status + '）';
        throw Object.assign(Error(message), { status: response.status, code: data?.error?.code });
      }
      const headers = response.headers;
      const tag = headers.get('etag');
      const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(headers.get('content-range') || '');
      const length = Number(headers.get('content-length'));
      const total = Number(match?.[3]);
      if (response.status !== 206 || !match || Number(match[1]) !== start ||
          Number(match[2]) !== Math.min(end, total - 1) || length !== Number(match[2]) - start + 1 ||
          length <= 0 || total > 512 * 1024 * 1024 || !/^"[a-f0-9]{64}"$/.test(tag) ||
          (headers.get('content-encoding') || 'identity') !== 'identity') {
        await response.body?.cancel();
        throw Error('模型分段响应不完整，请重新查询原任务。');
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length !== length) throw Error('模型分段被截断。', { cause: 'truncated' });
      return { bytes, total, tag };
    } catch (error) {
      const transient = error.name === 'TypeError' || error.name === 'TimeoutError' ||
        error.cause === 'truncated' || [408, 500, 502, 503, 504].includes(error.status);
      if (!transient || attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
}
