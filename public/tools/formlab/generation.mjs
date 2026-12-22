import { current, family, partsOf, addAsset, uid } from './project.mjs';
import { chooseRoute, orientations, roles } from './routing.mjs';
import { raster, suggest, asData, loadImage } from './image-tools.mjs';
import { matchDirection } from './cross-view.mjs';
import { imageModel } from './image-models.mjs';
import { faceRange, modelMime } from './model-options.mjs';

function imagesFor(p, part, kind) {
  const active = current(p),
    all = family(p).filter((a) => !a.partId || a.partId === part?.id);
  const usable = (a) => a && (!part || a.partId === part.id || part.masks[a.id]);
  if (
    kind === 'views' ||
    p.settings.input === 'active' ||
    (p.settings.input !== 'views' && active?.role === 'line')
  ) {
    const a = usable(active) ? active : all.find(usable);
    return a ? [a] : [];
  }
  const views = ['front', 'right', 'back', 'left', 'side', 'top']
    .map((role) => {
      const options = all.filter(
        (a) => (part?.viewMatch?.views[a.id] ? matchDirection(a) : a.role) === role && usable(a),
      );
      return (
        options.findLast((a) => part && a.partId === part.id) ||
        options.find((a) => a.id === active?.id) ||
        options.at(-1)
      );
    })
    .filter(Boolean);
  if (views.length && views[0].role === 'front') return views.slice(0, 4);
  if (p.settings.input === 'views' && views.length) return [views[0]];
  const source = [active, ...all.filter((a) => a.role === 'concept' || a.role === 'line'), ...views].find(
    usable,
  );
  const piece = part && source && all.find((a) => a.generatedPiece && a.parent === source.id && a.partId === part.id);
  if (piece) return [piece];
  return source ? [source] : [];
}
export async function planJobs(p, kind, available, market, nodeInput) {
  const settings = { ...p.settings, ...nodeInput?.settings };
  const all = partsOf(p).filter((part) =>
    !nodeInput || nodeInput.assets.some((a) => part.masks[a.id] || a.partId === part.id)),
    selected = all.find((z) => z.id === p.part);
  let parts = [null];
  if (kind === 'views') parts = [selected || null];
  else if (
    settings.scope === 'selected' ||
    (settings.scope === 'auto' && current(p)?.partId && selected)
  ) {
    if (!selected) throw new Error('先在部件列表中选中一个部件');
    parts = [selected];
  } else if (settings.scope === 'parts' || (settings.scope === 'auto' && all.length)) {
    parts = all.filter((x) => x.include !== false);
    if (!parts.length) throw new Error('请勾选参与建模的部件');
  }
  const list = [];
  for (const part of parts) {
    const assets = nodeInput
      ? nodeInput.assets.filter((a) => a.group === p.group && (!part || a.partId === part.id || part.masks[a.id]))
      : imagesFor(p, part, kind);
    if (assets.length > 4) throw Error('建模最多接收四张参考图，请调整节点输入');
    if (!assets.length) throw new Error((part?.name || '当前素材') + '缺少可用参考图');
    const first = assets[0],
      a = await suggest(first, part?.masks[first.id]);
    const config = { ...settings, ...part?.overrides };
    const texture = config.uv !== 'off' && (config.texture === 'auto' ? a.texture : config.texture === 'on');
    const uv = texture || (config.uv === 'auto' ? a.uv : config.uv === 'on');
    const opts = {
      mode: config.mode,
      geometryQuality: config.geometryQuality,
      topology: config.topology,
      pbr: texture && config.pbr !== false,
      delight: texture ? config.delight : undefined,
      textureSize: texture ? config.textureSize : undefined,
      format: config.format || 'glb',
    };
    let faces = config.faces === 'auto' ? a.faces : Number(config.faces);
    if (kind === 'model' && config.faces === 'auto' && (opts.mode || opts.topology === 'quad' || opts.geometryQuality)) {
      const [min, max] = faceRange(settings.modelService, opts);
      faces = Math.min(Math.max(faces, min), max);
    }
    if (!Number.isInteger(faces) || faces < 100 || faces > 5000000)
      throw new Error('请输入 100 到 5,000,000 之间的目标面数');
    const plan = {
      ...(kind === 'model' && opts),
      faces,
      uv,
      texture,
      priority: settings.priority,
      count: assets.length,
      hasFront: assets.some((v) => v.role === 'front'),
      otherAngles: assets.some((v) => !['front', 'right', 'back', 'left'].includes(v.role)) ||
        new Set(assets.map(v=>v.role)).size < assets.length,
      line: first.role === 'line',
      reason: a.reason,
    };
    const route = chooseRoute(
      kind,
      plan,
      available,
      market,
      kind === 'views' ? settings.viewsService : settings.modelService,
    );
    if (!route.choice) {
      const provider = route.candidates.find((item) => item.provider === settings.modelService);
      throw new Error(provider
        ? '当前设置无法提交给所选服务 · ' + provider.reasons.at(-1)
        : '没有可用的匹配方案，请检查视角、面数、布线和贴图设置');
    }
    list.push({
      kind,
      name: part?.name || first.name,
      group: p.group,
      partId: part?.id ?? null,
      sourceId: first.id,
      ...(nodeInput && { flowProducer: nodeInput.id }),
      refs: assets.map((v) => ({ asset: v, mask: part?.masks[v.id] || null })),
      plan,
      route: route.choice,
    });
  }
  return list;
}
export function inspectGlb(buffer, stripUV = false) {
  const v = new DataView(buffer);
  if (
    buffer.byteLength < 24 ||
    v.getUint32(0, true) !== 0x46546c67 ||
    v.getUint32(4, true) !== 2 ||
    v.getUint32(8, true) !== buffer.byteLength ||
    v.getUint32(16, true) !== 0x4e4f534a
  )
    throw new Error('下载文件不是有效的 GLB 2.0 模型');
  const len = v.getUint32(12, true),
    doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, len)));
  const primitives = (doc.meshes ?? []).flatMap((m) => m.primitives ?? []);
  if (!primitives.length) throw new Error('模型没有可用网格');
  let faces = 0,
    vertices = 0,
    withUV = 0;
  for (const pr of primitives) {
    const count = doc.accessors?.[pr.indices ?? pr.attributes?.POSITION]?.count || 0;
    vertices += doc.accessors?.[pr.attributes?.POSITION]?.count || 0;
    const mode = pr.mode ?? 4;
    faces += mode === 4 ? Math.floor(count / 3) : mode === 5 || mode === 6 ? Math.max(count - 2, 0) : 0;
    if (stripUV) {
      for (const obj of [pr.attributes, pr.extensions?.KHR_draco_mesh_compression?.attributes])
        if (obj) for (const k of Object.keys(obj)) if (/^TEXCOORD_/.test(k)) delete obj[k];
    }
    if (pr.attributes.TEXCOORD_0 !== undefined) withUV++;
  }
  const textures = doc.textures?.length || 0;
  if (stripUV && textures) throw new Error('供应商返回了带贴图的文件，请检查生成选项后重试');
  let blob;
  if (stripUV) {
    const j = new TextEncoder().encode(JSON.stringify(doc)),
      n = Math.ceil(j.length / 4) * 4,
      header = new Uint8Array(20 + n),
      view = new DataView(header.buffer);
    header.fill(32, 20);
    header.set(new Uint8Array(buffer, 0, 20));
    header.set(j, 20);
    view.setUint32(8, 20 + n + buffer.byteLength - 20 - len, true);
    view.setUint32(12, n, true);
    blob = new Blob([header, new Uint8Array(buffer, 20 + len)], { type: 'model/gltf-binary' });
  } else blob = new Blob([buffer], { type: 'model/gltf-binary' });
  return {
    blob,
    stats: {
      faces,
      vertices,
      meshes: doc.meshes.length,
      uv: withUV === 0 ? '无' : withUV === primitives.length ? '完整' : '部分',
      textures,
      materials: doc.materials?.length || 0,
      skins: doc.skins?.length || 0,
    },
  };
}
export function apiKeyFormatError(key) {
  return /^[\x21-\x7e]+$/.test(key) ? '' :
    '请粘贴 API Key 本身，去掉空格、换行、中文和 Bearer 前缀。';
}

export async function request(action, body, keys = {}, blob = false, signal) {
  if (action === 'view-sheet' || action === 'part-image') throw Object.assign(
    new Error('个人 Key 生图入口已关闭，本次未提交，请使用站内模型与报价确认'), { status: 409, notSubmitted: true });
  const provider = action==='view-sheet' ? imageModel(body.imageModel)?.provider :
    ['segment','part-image'].includes(action)?'gemini':body.provider,
    headers = { 'Content-Type': 'application/json', 'X-FormLab-Request': '1' };
  const key = keys[provider]?.trim();
  if (key) {
    const issue = apiKeyFormatError(key);
    if (issue) throw Object.assign(new Error('请求未发送。请在「连接 AI 服务」中更新密钥。' + issue), { status: 400 });
    headers['X-FormLab-' + provider] = key;
  }
  const response = await fetch('/api/tools/formlab/' + action, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw Object.assign(new Error(data.error || '请求失败（' + response.status + '）'), {
      status: response.status,
    });
  }
  return blob ? response.blob() : response.json();
}
export function runner(api) {
  let working = false,
    timer = null;
  const schedule = (ms = 0) => {
    clearTimeout(timer);
    timer = setTimeout(() => run().catch((e) => api.notice(e.message)), ms);
  };
  async function enqueue(plans) {
    const p = api.project(),
      jobs = [],
      batch = uid();
    for (const item of plans) {
      const images = [];
      for (const { asset, mask } of item.refs) {
        const c = await raster(asset, { mask, limit: 1440, trim: !!mask, square: !!mask, paper: false });
        images.push({ role: asset.role, src: c.toDataURL() });
      }
      jobs.push({
        id: uid(),
        batch,
        state: 'queued',
        created: Date.now(),
        kind: item.kind,
        name: item.name,
        group: item.group,
        partId: item.partId,
        sourceId: item.sourceId,
        refIds: item.refs.map(({ asset }) => asset.id),
        ...(item.flowProducer && { flowProducer: item.flowProducer }),
        ...(item.fromPreview && { fromPreview: true }),
        plan: item.plan,
        provider: item.route.provider,
        model: item.route.model,
        why: item.route.reasons,
        region: p.settings.region,
        autoSegment: p.settings.autoSegment !== false,
        segmentMethod: api.available().gemini ? 'gemini' : 'local',
        images,
        progress: 0,
      });
    }
    if (api.project() !== p) throw new Error('项目已切换，请在当前工程重新提交');
    p.jobs.push(...jobs);
    await api.saveNow();
    api.render();
    schedule();
  }
  async function enqueueProcessing(model, title, type, options, references = []) {
    const p = api.project();
    const images = [];
    for (const asset of references) {
      const c = await raster(asset, { limit: 1280 });
      images.push({ role: asset.role, src: c.toDataURL("image/png") });
    }
    if (api.project() !== p) throw Error("项目已切换，请在当前工程重新提交");
    const previous = p.jobs.find((j) => j.id === model.jobId && j.provider === "tripo" &&
      j.region === p.settings.region && j.state === "done" && Date.now() - j.created < 6 * 86400000);
    const job = {
      id: uid(), state: "queued", created: Date.now(), kind: "model", name: model.name + " · " + title,
      group: model.demo ? p.group ?? uid() : model.group, partId: model.partId ?? null, provider: "tripo",
      region: p.settings.region, progress: 0, images,
      plan: { uv: true, texture: type === "texture", format: options.format || "glb" },
      process: { type, modelId: model.id, settings: options, ...(previous?.remote && { input: previous.remote }) },
    };
    p.jobs.push(job);
    try { await api.saveNow(p); }
    catch (error) { p.jobs = p.jobs.filter((j) => j !== job); throw error; }
    api.render();
    schedule();
  }
  async function launch(j, p, kind = j.kind) {
    const postprocess = kind === 'unwrap' || kind === 'convert';
    let action = postprocess ? { parent: j.remote } : { images: j.images, plan: j.plan };
    if (j.process) {
      try {
        const { type, modelId, input, settings } = j.process;
        const operation = type === "rig" && j.step !== "rig" ? "rig-check" : type;
        action = { process: operation, settings, images: j.images, parent: input };
        if (!input) {
          const model = p.models.find((m) => m.id === modelId) || api.processingSource?.(modelId);
          if (!model) throw Error("源模型已移除");
          const response = await fetch(model.src);
          if (!response.ok) throw Error("读取源模型失败");
          const blob = await response.blob();
          if (blob.size > 20_000_000) throw Error("当前模型超过 20 MB，需使用近期且同区的 Tripo3D 任务或先减小文件");
          action.modelFormat = model.format || "glb";
          action.modelData = await asData(new Blob([blob], { type: modelMime[action.modelFormat] }));
        }
      } catch (error) {
        j.state = "failed";
        j.error = error.message;
        await api.saveNow(p);
        return;
      }
      kind = "process-model";
    } else if (postprocess) {
      j.geometryId = j.remote;
      j.step = kind;
    }
    j.state = 'submitting';
    await api.saveNow(p);
    api.render();
    try {
      const r = await request(
        'submit',
        { provider: j.provider, region: j.region, kind, ...action },
        api.keys(),
      );
      j.remote = r.id;
      if (j.process && r.input) j.process.input = r.input;
      j.state = 'running';
      j.progress = 0;
      delete j.images;
      j.error = '';
      await api.saveNow(p);
    } catch (e) {
      j.state =
        e.status && [400, 401, 402, 403, 404, 413, 422, 429].includes(e.status) ? 'failed' : 'uncertain';
      j.error = e.message + (j.state === 'uncertain' ? '。提交结果待确认，请检查供应商任务记录。' : '');
      await api.saveNow(p);
    }
  }
  async function collect(j, p, r) {
    const common = { id: j.remote, provider: j.provider, region: j.region };
    if (j.kind === 'views') {
      if (!r.views.length) throw new Error('供应商任务已结束，但没有返回视图');
      const newViews = p.assets.filter((a) => a.jobId === j.id);
      if (!newViews.length) {
        const imgs = [];
        for (const v of r.views) {
          if (j.provider === 'tripo' && v.role === 'left') continue;
          const f = await request('asset', { ...common, type: 'view', index: v.index }, api.keys(), true);
          const raw = await asData(f),
            im = await loadImage(raw);
          const c = document.createElement('canvas');
          c.width = im.width;
          c.height = im.height;
          c.getContext('2d').drawImage(im, 0, 0);
          imgs.push({ src: c.toDataURL(), w: im.width, h: im.height, ext: 'PNG', role: v.role });
        }
        if (!imgs.length) throw new Error('缺少可用的正交视图');
        for (const [i, im] of imgs.entries()) {
          const a = addAsset(
            p,
            im,
            im.role,
            j.group,
            (j.partId ? j.name + ' · ' : '') +
              (im.role === 'unknown' ? '待定视角 ' + (i + 1) : roles[im.role]),
          );
          if (p.assets.some((asset) => asset.id === j.sourceId)) a.parent = j.sourceId;
          a.partId = j.partId;
          a.jobId = j.id;
          newViews.push(a);
        }
        await api.saveNow(p);
      }
      const notes = [];
      if (newViews.some((x) => x.role === 'unknown') || newViews.length < 3)
        notes.push('请确认图片朝向，或裁切组合图。');
      if (j.autoSegment && !j.partId) {
        const { recognizeImage } = await import('./recognition.mjs');
        for (const a of newViews) {
          if (a.recognition === 'done') continue;
          if (a.recognition === 'started' && j.segmentMethod === 'gemini') {
            notes.push(a.name + '的识别曾中断，可在图片拆件中重试。');
            continue;
          }
          a.recognition = 'started';
          await api.saveNow(p);
          try {
            await recognizeImage(p, a, j.segmentMethod, (b) => request('segment', b, api.keys()));
            a.recognition = 'done';
          } catch (e) {
            a.recognition = 'failed';
            notes.push(a.name + '的自动识别未完成，可在图片拆件中重试。');
          }
          await api.saveNow(p);
        }
        notes.push('可在各视图的图片拆件面板中查看并提取候选轮廓。');
      }
      j.note = notes.join(' ');
    } else {
      const format = j.plan.format || 'glb';
      if (!r.hasModel) throw new Error('供应商任务已结束，但没有返回 ' + format.toUpperCase());
      const f = await request('asset', { ...common, type: 'model', format }, api.keys(), true);
      const buffer = await f.arrayBuffer();
      let blob, stats;
      if (format === 'fbx') {
        const header = new TextDecoder().decode(buffer.slice(0, 128));
        if (!/^(Kaydara FBX Binary|\s*;\s*FBX|\s*FBXHeaderExtension)/.test(header))
          throw new Error('供应商返回的文件不是有效的 FBX');
        blob = new Blob([buffer], { type: modelMime.fbx });
      } else {
        ({ blob, stats } = inspectGlb(buffer, !j.plan.uv && !j.plan.texture));
      }
      const src = await asData(blob);
      const model = {
        id: uid(),
        name: j.name,
        group: j.group,
        partId: j.partId,
        source: j.provider,
        jobId: j.id,
        stats,
        ...(j.process && { processedFrom: j.process.modelId }),
        ...(format === 'fbx' && { format }),
        src,
      };
      const existing = p.models.find((m) => m.jobId === j.id);
      if (!existing) p.models.push(model);
      j.resultId = existing?.id ?? model.id;
      if (stats && ((j.plan.uv && stats.uv !== '完整') || (j.plan.texture && !stats.textures)))
        j.note = '实测 UV 或贴图与请求不同，请查看模型属性。';
    }
    j.state = 'done';
    j.progress = 100;
    delete j.images;
    await api.saveNow(p);
    api.collected?.(p, j);
    api.notice(j.name + ' 已完成');
  }
  async function run() {
    if (working) return;
    const p = api.project(), j = p.jobs.find((x) => ['running', 'queued'].includes(x.state));
    if (!j) return;
    working = true;
    try {
      if (!api.available()[j.provider]) {
        j.state = 'paused';
        j.error = '需要连接原供应商后继续';
        await api.saveNow();
        return;
      }
      if (j.state === 'queued') {
        await launch(j, p);
        return;
      }
      try {
        const result = await request(
          'status',
          { id: j.remote, provider: j.provider, region: j.region, format: j.plan?.format },
          api.keys(),
        );
        j.progress = result.progress;
        j.error = '';
        if (result.phase === 'failed') {
          j.state = 'failed';
          j.error = result.error || '供应商任务失败';
        } else if (result.phase === 'done') {
          if (j.process?.type === "rig" && j.step !== "rig") {
            if (!result.riggable || !result.rigType) {
              j.state = "failed";
              j.error = "Tripo3D 检查为不可绑骨，请使用姿态清晰且完整的角色模型。";
            } else {
              j.process.settings.rigType = result.rigType;
              j.step = "rig";
              delete j.remote;
              await launch(j, p);
            }
          } else if (j.process) await collect(j, p, result);
          else if (
            j.kind === 'model' &&
            j.provider === 'meshy' &&
            !j.plan.texture &&
            j.plan.uv &&
            j.step !== 'unwrap'
          )
            await launch(j, p, 'unwrap');
          else if (j.kind === 'model' && j.provider === 'tripo' && j.plan.format === 'fbx' &&
              j.plan.topology !== 'quad' && j.step !== 'convert') {
            if (!result.hasModel) throw new Error('供应商没有返回可转换的模型');
            await launch(j, p, 'convert');
          } else await collect(j, p, result);
        }
        j.pollFailures = 0;
      } catch (e) {
        j.pollFailures = (j.pollFailures || 0) + 1;
        j.error = e.message;
        if (j.pollFailures >= 3 || [401, 403, 404].includes(e.status)) j.state = 'paused';
      }
      await api.saveNow(p);
    } finally {
      working = false;
      api.render();
      const open = api.project().jobs.find((j) => ['running', 'queued'].includes(j.state));
      if (open)
        schedule(open.state === 'queued' ? 50 : Math.min(45000, 4500 * 2 ** (open.pollFailures || 0)));
    }
  }
  return { enqueue, enqueueProcessing, schedule, isWorking: () => working };
}
