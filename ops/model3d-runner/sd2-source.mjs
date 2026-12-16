// MODEL3D-API01 runner source; install into tripo-runner/src/sd2-source.mjs without these two lines.
// Cost evidence: Tripo team balance read right before and after our own click (see README).
// sd2 as a second source of jobs: the daemon claims 3D tasks from sd2 (members' API requests), runs them in the
// same serial queue as local agents, then uploads the model and reports the real cost.
// Off unless ~/.sd2-tripo-runner/sd2.json exists: { "baseUrl": "https://sd2.youdooart.com", "runnerId": "mac-gouki" }.
// Windows reads the token from the process started by the DPAPI launcher; macOS uses its Keychain.
//
// Contract with sd2 (POST, JSON, header Authorization: Bearer <runner token>):
//   /api/internal/model3d-runner/claim      { runnerId }                       -> { task: null | { id, leaseToken, tool, args, maxTripoCredits, dryRun } }
//   /api/internal/model3d-runner/heartbeat  { taskId, leaseToken, stage }      -> { ok }   (lease is 10 min; we beat every 60 s)
//   /api/internal/model3d-runner/complete   multipart: meta = JSON { taskId, leaseToken, tripoTaskId, tripoCredits, dryRun, quote? },
//                                           file = the GLB (absent for dry runs)
//   /api/internal/model3d-runner/fail       { taskId, leaseToken, reason, submitted, tripoTaskId, tripoCredits }
// args use the same names as the MCP tools; image inputs come as URLs (image_url / image_urls / view_urls) and are
// downloaded to a temp folder first.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const HOME = process.env.TRIPO_RUNNER_HOME || path.join(os.homedir(), '.sd2-tripo-runner');
const CONFIG = path.join(HOME, 'sd2.json');
const INBOX = path.join(HOME, 'sd2-inputs');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function startSd2Source({ enqueue, findJob, waitJob, tripo, delay = sleep }) {
  let cfg;
  try { cfg = JSON.parse((await fs.readFile(CONFIG, 'utf8')).replace(/^\uFEFF/, '')); } catch { return false; }
  // The Windows launcher provides TRIPO_SD2_TOKEN without putting it in sd2.json.
  const token = process.env.TRIPO_SD2_TOKEN
    || (await promisify(execFile)('security', ['find-generic-password', '-s', 'sd2-model3d-runner-token', '-w'])).stdout.trim();
  const post = async (name, body, isForm) => {
    const r = await fetch(`${cfg.baseUrl}/api/internal/model3d-runner/${name}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, ...(!isForm && { 'content-type': 'application/json' }) },
      body: isForm ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    if (!r.ok) throw new Error(`sd2 ${name} ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return r.json();
  };

  // ponytail: one sd2 task in flight at a time (claim waits until the previous model is uploaded). Fine while Tripo
  // runs jobs one by one anyway; claim several at once if sd2 queues get long.
  // Breaker: on a Tripo-side problem (logged out, verification, throttling) or 3 failures in a row, stop claiming
  // for 30 min. Not claiming makes sd2 show the runner offline after 3 min, so members are not fed failing orders.
  // Before resuming, one balance read checks the session is back.
  const dedicated = cfg.runnerId === 'banzhuan-dedicated';
  let busy = false, fails = 0, pausedUntil = 0, checkedAt = 0;
  const pause = (why) => {
    pausedUntil = Date.now() + 30 * 60_000;
    if (dedicated) void post('heartbeat', { ready: false }).catch(() => {});
    console.log(new Date().toISOString(), '暂停接单 30 分钟：', why);
  };
  setInterval(async () => {
    if (busy || Date.now() < pausedUntil) return;
    busy = true;
    try {
      if (pausedUntil || dedicated && Date.now() - checkedAt >= 60_000) {
        try {
          const balance = await tripo.getBalance();
          if (balance.space !== 'team' || balance.credits == null) return pause('团队空间或余额不可用');
        } catch (e) { return pause(`恢复前自检未通过：${e.message}`); }
        if (dedicated) {
          await post('heartbeat', { ready: cfg.acceptTasks === true });
          checkedAt = Date.now();
        }
        if (pausedUntil) {
          pausedUntil = 0; fails = 0;
          console.log(new Date().toISOString(), '自检通过，恢复接单');
        }
      }
      if (dedicated && cfg.acceptTasks !== true) return;
      const { task } = await post('claim', { runnerId: cfg.runnerId, resumeOnly: true });
      if (!task) return;
      await runTask(task);
      if (dedicated) checkedAt = 0;
      const j = findJob((x) => x.sd2TaskId === task.id);
      if (j?.status === 'done') { fails = 0; return; }
      fails++;
      const err = String(j?.error || '');
      if (/未登录|团队空间|浏览器|has been closed|连不上独立 Chrome|验证|人机|频繁|异常|限制|封禁|上限|captcha|too many|429|403/i.test(err)) pause(err.slice(0, 120));
      else if (fails >= 3) pause(`连续 ${fails} 单失败，最近一单：${err.slice(0, 120)}`);
    } catch (e) {
      console.log(new Date().toISOString(), 'sd2 领任务出错', e.message);
    } finally {
      busy = false;
    }
  }, cfg.pollSec ? cfg.pollSec * 1000 : 15_000);

  async function runTask(t) {
    let stage = t.tripoTaskId ? 'generating' : 'queued';
    let job;
    let queueAttempted = !!t.resumeOnly || !!t.tripoTaskId;
    let lastResult;
    const beat = setInterval(() => post('heartbeat', { taskId: t.id, leaseToken: t.leaseToken, stage, ...(lastResult?.taskId && { tripoTaskId: lastResult.taskId }) }).catch(() => {}), 60_000);
    const report = { taskId: t.id, leaseToken: t.leaseToken };
    try {
      // A re-delivered task we already have a local record for must not be submitted again.
      job = findJob((j) => j.sd2TaskId === t.id);
      queueAttempted ||= !!job;
      if (!job && queueAttempted) return await reconcile({ status: 'missing' });
      if (job && job.status !== 'queued' && job.status !== 'running') {
        return await reconcile(job);
      }
      if (!job) {
        const args = { ...(await localInputs(t)), max_credits: t.maxTripoCredits ?? 100, dry_run: !!t.dryRun };
        if (args.model_type !== 'smart_mesh' && args.texture !== false) args.texture_quality ??= '2K';
        queueAttempted = true;
        job = await enqueue(t.tool, args, 'sd2', { sd2TaskId: t.id });
      }
      stage = 'running';
      try {
        job = await waitJob(job.id);
      } catch (error) {
        job = findJob(j => j.sd2TaskId === t.id);
        if (!job) throw error;
      }
      await reconcile(job);
    } catch (e) {
      const r = lastResult || findJob((j) => j.sd2TaskId === t.id)?.result;
      const knownUnsubmitted = r?.dryRun === true || (r?.submitted === false && job?.submitPhase !== 'clicking');
      if (/未登录|团队空间|has been closed|连不上独立 Chrome/.test(e.message)) pause('执行环境需恢复');
      await post('fail', { ...report, reason: e.message,
        submitted: !!r?.submitted || !!r?.taskId || (queueAttempted && !knownUnsubmitted),
        tripoTaskId: t.tripoTaskId ?? r?.taskId ?? null, tripoCredits: r?.costEvidence?.credits ?? null }).catch(error => {
        console.error('sd2 原单回报未送达，保留本地任务等待原号接续', t.id, error.message);
      });
    } finally {
      clearInterval(beat);
    }

    // Retrying here can only read the durable original, query it or deliver its file.
    // The enqueue path above is never part of a retry.
    async function reconcile(original) {
      for (let attempt = 0; ; attempt++) {
        const current = findJob(j => j.sd2TaskId === t.id) || original;
        const r = current.result;
        lastResult = r;
        const beforeClick = current.submitPhase === 'preparing' && ['failed', 'interrupted'].includes(current.status);
        if (!t.tripoTaskId && !r?.taskId && !r?.submitted && (beforeClick || (r?.submitted === false && !r.dryRun && !current.submitPhase))) {
          return post('fail', { ...report, reason: '生成前中断，未提交。', preSubmit: true, submitted: false,
            tripoTaskId: null, tripoCredits: r?.costEvidence?.credits ?? null });
        }
        try {
          if (current.status !== 'done' || (!r?.dryRun && (!r?.submitted || !r.taskId))) throw new Error('原任务提交结果未确认');
          if (t.tripoTaskId && r.taskId !== t.tripoTaskId) throw new Error('原任务编号不一致');
          return await finish(r);
        } catch (error) {
          if (attempt >= 3 || /sd2 .* 409:/.test(error.message)) throw error;
          await delay(10_000 * 2 ** attempt);
        }
      }
    }

    async function finish(r) {
      if (!!t.dryRun !== !!r.dryRun) throw new Error('演练任务返回了非演练结果，停止交付并核对原单');
      const meta = { ...report, tripoTaskId: r.taskId ?? null,
        tripoCredits: r.dryRun ? 0 : r.costEvidence?.credits ?? null,
        dryRun: !!r.dryRun, ...(!r.dryRun && { costEvidence: r.costEvidence ?? null }) };
      const form = new FormData();
      if (r.dryRun) {
        meta.quote = { button: r.button, settings: r.settings };
      } else {
        stage = 'generating';
        // Persist acceptance before the first query/download can fail; periodic heartbeats may be 60s away.
        await post('heartbeat', { ...report, stage, tripoTaskId: r.taskId });
        for (;;) {
          const s = await tripo.getTask(r.taskId);
          if (s.status === 'done') break;
          if (s.status !== 'running') throw new Error('Tripo 原任务状态 ' + s.status);
          await delay(30_000);
        }
        if (!r.costEvidence || !(r.costEvidence.credits > 0)) throw new Error('缺少绑定上游原号的实际扣款凭证，不按按钮报价结算');
        stage = 'uploading';
        const file = await tripo.download(r.taskId, 'GLB');
        form.append('file', new Blob([await fs.readFile(file.path)], { type: 'model/gltf-binary' }), path.basename(file.path));
      }
      form.append('meta', JSON.stringify(meta));
      return post('complete', form, true);
    }
  }

  // sd2 sends image URLs; the browser upload needs local files.
  async function localInputs(t) {
    const a = { ...t.args };
    const dir = path.join(INBOX, t.id);
    const fetchTo = async (url, name) => {
      await fs.mkdir(dir, { recursive: true });
      const r = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(120_000) });
      if (!r.ok) throw new Error(`取输入图失败 ${r.status}`);
      const ext = (r.headers.get('content-type') || '').includes('png') ? '.png' : (r.headers.get('content-type') || '').includes('webp') ? '.webp' : '.jpg';
      const file = path.join(dir, name + ext);
      await fs.writeFile(file, Buffer.from(await r.arrayBuffer()));
      return file;
    };
    if (a.image_url) a.image = await fetchTo(a.image_url, 'image');
    if (a.image_urls) a.images = await Promise.all(a.image_urls.map((u, i) => fetchTo(u, `image-${i}`)));
    if (a.view_urls) a.views = Object.fromEntries(await Promise.all(Object.entries(a.view_urls).map(async ([k, u]) => [k, await fetchTo(u, k)])));
    delete a.image_url; delete a.image_urls; delete a.view_urls;
    return a;
  }

  console.log(new Date().toISOString(), `sd2 任务来源已开启：${cfg.baseUrl}`);
  return true;
}
