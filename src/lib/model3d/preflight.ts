import { randomUUID } from 'node:crypto';
import { prisma, retrySqliteBusy } from '@/lib/prisma';
import { CustomerApiError, loadApiContext, recheckApiContext, type ApiContext, type ApiTx } from '@/lib/customer-api/auth';
import { estimatedTripoCredits, type Model3DInput } from './contract';
import { configuredModel3DRunnerId, freshState, model3dSettings, runnerState } from './settings';
import { inputAssets } from './tasks';

// One browser. Keep the last few receipts long enough for the caller to poll.
// The slot only references an existing quote, never stores an image or a prompt.
const key = 'model3d-preflight:v1';
type Check = {
  id: string; quoteId: string; keyId: string; userId: string; customerId: string;
  started: number; until: number; claimed?: boolean;
  result?: { at: number; reason: string; cost?: number; verified: boolean; ready: boolean; sufficient: boolean };
};
async function readChecks(tx: ApiTx) {
  const row = await tx.platformSetting.findUnique({ where: { key } });
  const list: Check[] = row ? JSON.parse(row.value_json) : [];
  return list.filter(item => item.until > Date.now());
}
async function saveChecks(tx: ApiTx, list: Check[]) {
  const value_json = JSON.stringify(list.slice(-32));
  await tx.platformSetting.upsert({ where: { key }, create: { key, value_json }, update: { value_json } });
}

async function loadQuote(tx: ApiTx, owner: Pick<Check, 'quoteId'|'customerId'|'userId'|'keyId'>, caller?: ApiContext) {
  const fresh = caller?.device ? await recheckApiContext(tx, caller, 'model3d:write')
    : await loadApiContext(tx, owner.keyId, 'model3d:write', ['model3d']);
  if (fresh.user.id !== owner.userId || fresh.customer.id !== owner.customerId)
    throw new CustomerApiError('INVALID_KEY', '当前身份已变化。', 403);
  const quote = await tx.apiQuote.findFirst({ where: { id: owner.quoteId, product: 'model3d', customer_id: owner.customerId } });
  if (!quote || quote.expires_at.getTime() <= Date.now()) throw new CustomerApiError('QUOTE_EXPIRED', '报价无效或已过期，请重新报价。', 409);
  if (await tx.model3DTask.findUnique({ where: { quote_id: quote.id } })) throw new CustomerApiError('QUOTE_USED', '该报价已建单，请查原任务。', 409);
  const settings = await model3dSettings(tx);
  if (settings.revision !== quote.rate_revision) throw new CustomerApiError('PRICING_CHANGED', '价格已变化，请重新报价。', 409);
  const input: Model3DInput = JSON.parse(quote.input_json);
  if (!input.dryRun && process.env.MODEL3D_DRY_RUN_ONLY !== '0') throw new CustomerApiError('DRY_RUN_REQUIRED', '当前只接受演练。', 403);
  const assets = await inputAssets(tx, owner.userId, input.assetIds);
  if (JSON.stringify(assets) !== quote.asset_versions_json) throw new CustomerApiError('ASSET_CHANGED', '输入已变化，请重新报价。', 409);
  return { input, quote, assets };
}

const descriptions: Record<string, string> = {
  offline: '搬砖离线', busy: '工作台正忙', checking: '正在复核工作台', paused: '接单已暂停',
  login: '等待登录恢复', identity: '账号或团队未核实', images: '图片读取或预览未通过',
  settings: '网页设置未核实', button: '生成按钮或费用未核实', browser: '工作台检查失败',
  network: '工作台网络异常', expired: '检查已过期', changed: '执行器已切换，请重新预检',
  price: '网页价格与报价不符，请重新报价', balance: '团队余额不足', pending: '等待搬砖实测',
  checked: '网页预检通过，等待确认', unknown: '工作台未就绪',
};
type Contact = { online: boolean; ready: boolean; runnerId: string | null; version: string | null; reason: string };
function report(input: Model3DInput, points: number, max: number, runner: Contact, reason: string, check?: Check) {
  const result = check?.result;
  const expected = estimatedTripoCredits(input);
  if (reason === 'checked') {
    if (!result?.verified) reason = 'settings';
    else if (!result.ready) reason = 'button';
    else if (result.cost !== expected) reason = 'price';
    else if (!result.sufficient) reason = 'balance';
  }
  const verified = !!result?.verified;
  const settings = input.args;
  const rows: { label: string; value: string; status: string }[] = [];
  const add = (label: string, value: string, ok?: boolean) =>
    rows.push({ label, value, status: ok === true ? 'pass' : ok === false ? 'fail' : 'unknown' });
  const message = descriptions[reason] ?? descriptions.unknown;
  add('搬砖接单机', runner.online ? '在线' : '离线', runner.online);
  add('执行器版本', runner.version ?? '未知', runner.version ? true : undefined);
  add('Tripo 账号与团队', verified ? '指定账号、团队匹配' : '未核实', verified || (reason === 'identity' ? false : undefined));
  add('团队余额', verified ? result!.sufficient ? '充足' : '不足' : '未核实', verified ? result!.sufficient : undefined);
  const setting = (label: string, value: string) => add(label, verified ? value : value + '（待核实）', verified || undefined);
  setting('输入', input.inputMode === 'multiview' ? '前、左、右、后 4/4' : input.inputMode === 'text' ? '文字' : '单图');
  setting('模型', String(settings.ai_model));
  if (settings.ultra_geometry !== undefined) setting('几何精度', settings.ultra_geometry ? '超清' : '普通');
  setting('面数', String(settings.face_limit));
  if (settings.texture !== undefined) setting('贴图', settings.texture ? String(settings.texture_quality) : '关闭');
  add('生成按钮', verified ? result!.ready ? '可用' : '不可用' : '未核实', verified ? result!.ready : reason === 'button' ? false : undefined);
  add('Tripo 网页费用', result?.cost == null ? '未核实' : result.cost + ' 积分', result?.cost == null ? undefined : result.cost === expected);
  add('站内报价', `预计 ${points} 点，确认提交时最多预留 ${max} 点`, true);
  const markdown = ['| 检查项 | 结果 |', '| --- | --- |', ...rows.map(row =>
    `| ${row.label} | ${row.status === 'pass' ? '✅' : row.status === 'fail' ? '❌' : '⚪'} ${row.value.replace(/[|\r\n]/g, ' ')} |`),
    '', message + '。预检未建单、未预留积分。'].join('\n');
  return { status: reason === 'pending' ? 'pending' : reason === 'checked' ? 'passed' : 'blocked',
    preflightId: check?.id, checkedAt: result && new Date(result.at).toISOString(), reason, message, rows, markdown };
}

export async function preflightModel3D(context: ApiContext, body: Record<string, unknown>, runner: Contact) {
  const { quoteId, preflightId } = body;
  if (typeof quoteId !== 'string' || !quoteId || (preflightId !== undefined && typeof preflightId !== 'string')
    || Object.keys(body).some(name => !['quoteId','preflightId'].includes(name))) throw new CustomerApiError('INVALID_PREFLIGHT', '请提供本人的报价编号。');
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const owner = { quoteId, keyId: context.key.id, customerId: context.customer.id, userId: context.user.id };
    const { input, quote } = await loadQuote(tx, owner, context);
    const checks = await readChecks(tx);
    const state = await runnerState(tx);
    const view = (reason: string, check?: Check) => report(input, quote.points, quote.max_cost_points, runner, reason, check);
    const current = checks.find(c => c.quoteId === quoteId && c.keyId === context.key.id && c.userId === context.user.id);
    if (preflightId !== undefined && current?.id !== preflightId) return view('expired');
    if (!runner.online) return view('offline');
    if (current) {
      if (!state || current.started !== state.started) return view('changed');
      // A successful preview releases the browser before the next idle self-check.
      if (current.result?.reason === 'checked' && !freshState(state)) {
        if (state.reason === 'busy' && Date.now() - current.result.at < 20000) return view('pending', current);
        return view(state.reason === 'ready' ? 'expired' : state.reason ?? 'unknown');
      }
      return view(current.result?.reason ?? 'pending', current);
    }
    if (!freshState(state) || !state?.started) return view(runner.ready || runner.reason === 'ready' ? 'checking' : runner.reason);
    if (checks.some(c => !c.result)) return view('busy');
    const check: Check = { ...owner, id: 'pf-' + randomUUID(), started: state.started,
      until: Math.min(Date.now() + 120000, quote.expires_at.getTime()) };
    await saveChecks(tx, [...checks, check]);
    return view('pending', check);
  }));
}

export async function claimPreflight(tx: ApiTx, started: number) {
  const list = await readChecks(tx);
  const check = list.find(item => item.started === started && !item.claimed && !item.result);
  if (!check) return;
  try {
    const { input } = await loadQuote(tx, check);
    check.claimed = true;
    await saveChecks(tx, list);
    return { check, input };
  } catch (error) {
    if (!(error instanceof CustomerApiError)) throw error;
    await saveChecks(tx, list.filter(c => c !== check));
  }
}
export async function preflightAsset(tx: ApiTx, id: string, assetId: string) {
  const check = (await readChecks(tx)).find(c => c.id === id && c.claimed && !c.result);
  if (check && check.started === (await runnerState(tx))?.started) {
    const { assets } = await loadQuote(tx, check);
    const asset = assets.find(row => row.id === assetId);
    if (asset) return asset;
  }
  throw new CustomerApiError('INPUT_DENIED', '预检输入不可用。', 403);
}

export async function finishPreflight(body: Record<string, unknown>) {
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const checks = await readChecks(tx);
    const check = checks.find(c => c.claimed && c.id === body.id && c.started === body.started);
    if (!check || body.runnerId !== configuredModel3DRunnerId() || check.started !== (await runnerState(tx))?.started)
      throw new CustomerApiError('PREFLIGHT_EXPIRED', '预检已失效。', 409);
    if (check.result) return { ok: true };
    const reason = String(body.reason);
    if (!['checked','button','busy','browser','images','settings','identity'].includes(reason))
      throw new CustomerApiError('INVALID_PREFLIGHT', '预检结果无效。');
    const cost = typeof body.cost === 'number' && Number.isSafeInteger(body.cost) && body.cost > 0 ? body.cost : undefined;
    check.result = { at: Date.now(), reason, cost, verified: body.settingsVerified === true,
      ready: body.ready === true, sufficient: body.sufficient === true };
    await saveChecks(tx, checks);
    return { ok: true };
  }));
}
