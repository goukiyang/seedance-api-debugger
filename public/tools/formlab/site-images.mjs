import { esc } from './icons.mjs';
import { addAsset } from './project.mjs';
import { asBlob, asData, loadImage, raster } from './image-tools.mjs';
import { uploadImageAssets } from './sd2-bridge.mjs?v=3';
import { imageModel, imageOptions, imageOptionIssue, setSiteImageModels } from './image-models.mjs';
import { hasUnconfirmedImages } from './flow-status.mjs';
import { assetKey, inputImages, syncFlow, wiredNodes } from './workflow.mjs';

const endpoint = '/api/tools/formlab/image';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function fingerprint(p, n) {
  const text = JSON.stringify([n.imageModel, n.imageOptions, wiredNodes(p.flow, n, 'text')[0]?.text,
    inputImages(p, n).map(asset => [asset.id, asset.src])]);
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
}

export function createSiteImages(api) {
  let account = null;
  const watchers = new Map(), reads = new Map();
  async function refresh() {
    const response = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || '站内模型目录读取失败，原选择已保留');
    account = data.account;
    setSiteImageModels(data.models);
    api.render();
    return data;
  }
  async function call(operation, generation, extra = {}) {
    const response = await fetch(endpoint, { method: 'POST', headers: {
      'Content-Type': 'application/json', 'X-FormLab-Request': '1',
    }, body: JSON.stringify({ operation, account: generation.account, requestId: generation.requestId, ...extra }), signal: AbortSignal.timeout(30000) });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error || '站内生图操作未完成'), {
      status: response.status, notSubmitted: data.notSubmitted === true,
    });
    return data;
  }
  const current = (p, n, generation) => api.project() === p && p.flow.nodes.includes(n) && n.generation === generation;
  async function persist(p, n, generation) {
    if (!current(p, n, generation)) return false;
    api.render();
    await api.save(p);
    return true;
  }
  async function appendImage(p, n, generation, item, attach) {
    let asset = p.assets.find(value => value.sd2TaskId === item.taskId);
    if (asset) return asset;
    const response = await fetch(item.src, { cache: 'no-store' });
    if (!response.ok) throw Error('本站原图暂不可读取，请按原号核对，勿重新生成');
    const blob = await response.blob(), src = await asData(blob), image = await loadImage(src);
    if (!current(p, n, generation)) return null;
    asset = addAsset(p, { src, w: image.naturalWidth || image.width, h: image.naturalHeight || image.height,
      ext: blob.type === 'image/jpeg' ? 'JPEG' : blob.type === 'image/webp' ? 'WEBP' : 'PNG',
      sd2AssetId: item.assetId, sd2TaskId: item.taskId, imageModel: item.model,
      ...(attach ? { flowSheet: true, flowProducer: n.id } : {}),
      siteRequestId: generation.requestId }, 'unknown', n.group, '生成图片 ' + item.ordinal);
    if (attach) {
      asset.parent = generation.sourceIds[0];
      const previous = p.flow.edges.filter(edge => edge.from === n.id && edge.slot === 'source').map(edge => edge.to);
      syncFlow(p);
      for (const edge of p.flow.edges) if (edge.slot === 'image' && (edge.from === n.id || previous.includes(edge.from))
        && p.flow.nodes.some(node => node.id === edge.to && node.followProducer === n.id)) edge.from = assetKey(asset.id);
    }
    return asset;
  }
  async function consume(p, n, generation, response) {
    if (!current(p, n, generation)) return;
    if (generation.finished && generation.phase === 'cancelled' && !response.cancelled) return;
    if (response.cancelled) {
      generation.finished = true; generation.phase = 'cancelled'; generation.state = 'paused';
      generation.label = '已取消未提交报价，输入保留'; generation.detail = '';
      await persist(p, n, generation);
      return;
    }
    if (response.accepted) generation.submitAttempted = true;
    if (response.prepared && !generation.submitAttempted && !generation.cancelAttempted) {
      generation.quote = response.quote;
      generation.phase = response.quote ? 'quoted' : 'quoting';
      generation.state = 'paused';
      generation.label = response.quote ? '费用待确认' : '原报价尚未完成';
      generation.detail = response.error;
      if (!await persist(p, n, generation)) throw Error('当前文档已变化，未继续读取报价');
      return;
    }
    const attach = generation.sourceFingerprint === await fingerprint(p, n);
    if (!current(p, n, generation)) return;
    const remote = response.items || [];
    for (const local of generation.items) {
      const item = remote.find(value => value.ordinal === local.ordinal);
      if (!item) continue;
      Object.assign(local, { taskId: item.taskId, serverAssetId: item.assetId, src: item.src, model: item.model,
        state: item.running ? 'running' : item.pending ? 'uncertain' : item.src ? 'done' : 'failed', detail: item.error });
      if (item.src) {
        try {
          const asset = await appendImage(p, n, generation, item, attach);
          if (asset) Object.assign(local, { assetId: asset.id, state: 'done', detail: '' });
        } catch (error) { local.state = 'uncertain'; local.detail = error.message; }
      }
    }
    if (!current(p, n, generation)) return;
    const completed = generation.items.filter(item => item.state === 'done').length;
    generation.finished = response.done === true && generation.items.length > 0 && generation.items.every(item => ['done', 'failed'].includes(item.state));
    generation.phase = generation.finished ? 'done' : 'accepted';
    generation.state = generation.finished ? completed ? 'done' : 'failed' : response.poll ? 'running' : 'uncertain';
    generation.label = generation.finished ? completed ? '图片已生成' : '本次未交付图片' : response.poll ? '原任务处理中' : '原任务结果待核对';
    generation.count = completed + ' / ' + generation.items.length + ' 完成';
    generation.detail = response.error || (!attach ? '当前输入已变化，原结果另放在画布并保存在站内素材，未替换当前节点输出' : '');
    try { await persist(p, n, generation); }
    catch (error) {
      generation.finished = false; generation.state = 'uncertain'; generation.phase = 'accepted';
      generation.label = '原图与任务保留，本机保存尚未确认';
      throw error;
    }
  }
  async function query(p, n, generation, watch = false) {
    if (!reads.has(generation)) {
      const reading = call('result', generation).then(async response => {
        if (current(p, n, generation) && generation.account === account) await consume(p, n, generation, response);
        return response;
      }).finally(() => { if (reads.get(generation) === reading) reads.delete(generation); });
      reads.set(generation, reading);
    }
    const response = await reads.get(generation);
    if (!response.poll) watchers.delete(generation);
    if (watch && response.poll && current(p, n, generation) && !generation.finished) backgroundWatch(p, n, generation);
    return response;
  }
  function backgroundWatch(p, n, generation) {
    if (watchers.has(generation)) return;
    const token = {};
    watchers.set(generation, token);
    void (async () => {
      for (let attempt = 0; attempt < 60; attempt++) {
        await sleep(3000);
        if (watchers.get(generation) !== token || !current(p, n, generation) || generation.account !== account || generation.finished) return;
        const response = await query(p, n, generation);
        if (!response.poll || generation.finished) return;
      }
      if (current(p, n, generation) && !generation.finished) {
        generation.state = 'uncertain'; generation.label = '原任务仍在处理，可按原号继续核对';
        await persist(p, n, generation);
      }
    })().catch(async error => {
      if (current(p, n, generation) && !generation.finished) {
        generation.state = 'uncertain'; generation.label = '原号自动查询已暂停，请手动核对'; generation.detail = error.message;
        await persist(p, n, generation).catch(() => {});
      }
    }).finally(() => { if (watchers.get(generation) === token) watchers.delete(generation); });
  }
  async function confirm(p, n, generation, requote = false) {
    if (generation.submitAttempted || generation.cancelAttempted || generation.finished) throw Error('原操作已提交、取消或尚未核对，请只查原号');
    if (!generation.quote || requote || generation.requoteRequired || Date.parse(generation.quote.expiresAt) <= Date.now()) {
      generation.phase = 'quoting'; generation.label = '正在读取原号报价';
      if (!await persist(p, n, generation)) throw Error('当前文档已变化，未继续读取报价');
      const response = await call('quote', generation, { ...(generation.input ? { input: generation.input } : {}),
        requote: requote || generation.requoteRequired === true });
      if (!current(p, n, generation) || generation.finished || generation.cancelAttempted) return;
      generation.quote = response.quote; generation.phase = 'quoted'; generation.state = 'paused'; generation.requoteRequired = false;
      if (!await persist(p, n, generation)) return;
    }
    const quote = generation.quote;
    const reply = await api.modal('确认生成费用', '<p>' + quote.count + ' 张图片，预计合计 ' +
      esc(String(quote.amount)) + ' 积分。按站内报价预留及结算。</p><p>确认后只查本批原号，不会自动重复提交。</p>',
      [['cancel', '暂不提交', 'btn'], ['ok', '确认并生成', 'primary']]);
    const canSubmit = () => current(p, n, generation) && !generation.finished && !generation.cancelAttempted
      && !generation.submitAttempted && generation.phase === 'quoted' && generation.quote?.id === quote.id;
    if (!reply || reply.choice !== 'ok' || !canSubmit()) return;
    if (generation.sourceFingerprint !== await fingerprint(p, n)) throw Error('输入已变化，尚未提交。请取消原报价后明确创建新任务');
    if (!canSubmit()) return;
    generation.submitAttempted = true; generation.phase = 'submitting'; generation.state = 'submitting'; generation.label = '正在提交原批次';
    try {
      if (!await persist(p, n, generation)) throw Error('当前文档已变化，本次未提交');
    } catch (error) {
      generation.submitAttempted = false; generation.phase = 'quoted'; generation.state = 'paused';
      throw error;
    }
    try { await call('submit', generation, { confirmed: true, quoteId: quote.id, inputHash: quote.inputHash }); }
    catch (error) {
      if (error.notSubmitted) {
        generation.submitAttempted = false; generation.requoteRequired = true; generation.phase = 'quoted';
        generation.state = 'paused'; generation.label = '本次尚未受理，请重新核对报价'; generation.detail = error.message;
        await persist(p, n, generation);
      }
      throw error;
    }
    await query(p, n, generation, true);
  }
  async function generate(n, images) {
    if (hasUnconfirmedImages(n.generation)) throw Error('本节点原任务尚未核对，请保留原号，勿重复提交');
    const p = api.project();
    api.notice('正在核对站内模型目录，原输入保留');
    await refresh();
    if (api.project() !== p || !p.flow.nodes.includes(n)) throw Error('当前文档已变化，请在目标节点继续');
    const model = imageModel(n.imageModel), settings = imageOptions(n.imageOptions, model);
    const issue = imageOptionIssue(model, settings, images.length);
    if (issue) throw Error(issue);
    const prompt = wiredNodes(p.flow, n, 'text')[0]?.text?.trim();
    if (!prompt || prompt.length > 3000) throw Error('请连接提示词并填写不超过 3000 字的生成要求');
    api.checkpoint();
    const generation = n.generation = { transport: 'site', account, requestId: crypto.randomUUID(), projectId: p.id, nodeId: n.id,
      sourceIds: images.map(asset => asset.id), sourceFingerprint: await fingerprint(p, n), phase: 'preparing',
      state: 'running', label: '正在准备本站参考素材', finished: false, submitAttempted: false,
      items: Array.from({ length: settings.count }, (_, index) => ({ id: crypto.randomUUID(), ordinal: index + 1, state: 'not_submitted' })) };
    api.busy(true);
    try {
      if (!await persist(p, n, generation)) throw Error('当前文档已变化，本次未提交');
      const files = [];
      for (const asset of images) {
        const canvas = await raster(asset, { limit: images.length > 4 ? 1120 : 1440 });
        files.push(new File([await asBlob(canvas)], asset.name + '.png', { type: 'image/png' }));
      }
      const uploaded = await uploadImageAssets(files);
      if (uploaded.length !== images.length || uploaded.some(item => !item.assetId)) throw Error('参考素材上传尚未确认，本次尚未报价');
      if (!current(p, n, generation) || generation.sourceFingerprint !== await fingerprint(p, n)) throw Error('输入已变化，尚未报价或提交');
      generation.input = { model: model.id, prompt, count: settings.count, quality: settings.quality,
        resolution: settings.size, aspect_ratio: settings.ratio, reference_assets: uploaded.map(item => item.assetId) };
      generation.phase = 'quoting'; generation.label = '正在读取本站总报价';
      if (!await persist(p, n, generation)) throw Error('当前文档已变化，尚未报价或提交');
      await confirm(p, n, generation);
    } catch (error) {
      if (current(p, n, generation)) {
        generation.detail = error.message;
        generation.state = generation.submitAttempted ? 'uncertain' : 'paused';
        generation.label = generation.submitAttempted ? '原提交结果待核对，勿重复提交' : '尚未提交，输入已保留';
        await persist(p, n, generation).catch(() => api.notice('本机保存失败，请保留当前页面并导出工程；原号 ' + generation.requestId));
      }
      throw error;
    } finally { api.busy(false); api.render(); }
  }
  async function recover(n, show = true) {
    const p = api.project(), generation = n.generation;
    if (generation?.transport !== 'site') throw Error('旧供应商请求只能核对原供应商记录，不会转换或重发到站内');
    if (generation.account !== account) throw Error('请切回原账号核对本节点原任务；其他独立节点可正常使用');
    api.busy(true);
    if (show) api.notice('正在按原号核对任务，输入保留');
    let response;
    try { response = await query(p, n, generation, true); }
    catch (error) {
      if (current(p, n, generation) && !generation.finished) {
        generation.state = 'uncertain'; generation.label = '原号查询暂未完成，勿重复提交'; generation.detail = error.message;
        await persist(p, n, generation).catch(() => {});
      }
      throw error;
    } finally { api.busy(false); api.render(); }
    if (show && current(p, n, generation)) await api.modal('原任务核对', '<p>原号 ' + esc(generation.requestId) + '</p>' +
        (response.items || []).map(item => '<section><p>第 ' + item.ordinal + ' 张 · ' + esc(item.src ? '图片可用' : item.error || item.status) +
          (item.src ? ' <a href="' + esc(item.src) + '" download>下载原图</a>' : '') + '</p>' +
          (item.src ? '<img src="' + esc(item.src) + '" alt="第 ' + item.ordinal + ' 张原图" style="max-width:100%;max-height:50vh;object-fit:contain">' : '') + '</section>').join('') +
        (response.error ? '<p>' + esc(response.error) + '</p>' : ''));
  }
  async function resumeQuote(n, requote = false) {
    const p = api.project(), generation = n.generation;
    if (generation?.transport !== 'site' || generation.account !== account) throw Error('请在原账号核对本站原报价');
    api.busy(true);
    try { await confirm(p, n, generation, requote); }
    catch (error) {
      generation.detail = error.message;
      if (generation.submitAttempted) { generation.state = 'uncertain'; generation.label = '原提交结果待核对，勿重复提交'; }
      await persist(p, n, generation).catch(() => api.notice('本机保存未成功，请保留当前页面和原号'));
      throw error;
    }
    finally { api.busy(false); api.render(); }
  }
  async function cancelQuote(n) {
    const p = api.project(), generation = n.generation;
    if (generation?.transport !== 'site' || generation.submitAttempted) throw Error('已经尝试提交，只能核对原号，不能取消后重发');
    generation.cancelAttempted = true; generation.state = 'uncertain'; generation.label = '正在确认取消原报价';
    if (!await persist(p, n, generation)) throw Error('当前文档已变化，请保留原号核对');
    api.busy(true);
    try {
      const response = await call('cancel', generation);
      if (!response.cancelled) throw Error('取消结果尚未确认，请按原号核对');
      await consume(p, n, generation, response);
    } catch (error) {
      generation.detail = error.message; generation.label = '取消结果待核对，原号与输入保留';
      await persist(p, n, generation).catch(() => {});
      throw error;
    } finally { api.busy(false); api.render(); }
  }
  async function restore() {
    const p = api.project();
    for (const node of p.flow?.nodes || []) if (node.generation?.transport === 'site' && !node.generation.finished
      && node.generation.account === account && node.generation.phase !== 'preparing') await recover(node, false).catch(error => api.notice(error.message));
  }
  return { refresh, generate, recover, resumeQuote, cancelQuote, restore };
}
