import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { readGlb } from './glb-container.mjs';
import { findTuanjieProjects, focusTuanjie, importTuanjieAsset, queueTuanjieSceneImport } from './tuanjie-projects.mjs';

const site = 'https://sd2.youdooart.com';
const host = '127.0.0.1', port = 4387, maxBytes = 65_000_000;
const execute = promisify(execFile);
const issue = (message, status = 400) => Object.assign(new Error(message), { status });
const response = (res, data, status = 200) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
};

async function readBody(req, limit) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      throw issue('文件超过连接器大小限制。', 413);
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

async function findBlender() {
  if (process.platform !== 'win32') return null;
  const configured = process.env.FORMLAB_BLENDER_EXE;
  const root = path.join(process.env.ProgramFiles || 'C:/Program Files', 'Blender Foundation');
  const directories = await readdir(root, { withFileTypes: true }).catch(() => []);
  const candidates = directories.filter(entry => entry.isDirectory() && /^Blender [\d.]+$/.test(entry.name))
    .map(entry => path.join(root, entry.name, 'blender.exe'))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  if (configured && path.isAbsolute(configured) && path.basename(configured).toLowerCase() === 'blender.exe') {
    candidates.unshift(configured);
  }
  for (const candidate of candidates) {
    if ((await stat(candidate).catch(() => null))?.isFile()) return candidate;
  }
  return null;
}

async function convertToFbx(blender, directory, bytes) {
  const input = path.join(directory, 'model.glb'), output = path.join(directory, 'model.fbx');
  const script = path.join(directory, 'convert.py');
  await writeFile(input, bytes);
  await writeFile(script, [
    'import bpy, sys',
    'source, destination = sys.argv[sys.argv.index("--") + 1:]',
    'bpy.ops.wm.read_factory_settings(use_empty=True)',
    'if "FINISHED" not in bpy.ops.import_scene.gltf(filepath=source):',
    '    raise RuntimeError("GLB import failed")',
    'if "FINISHED" not in bpy.ops.export_scene.fbx(filepath=destination, add_leaf_bones=False, path_mode="COPY", embed_textures=True):',
    '    raise RuntimeError("FBX export failed")',
  ].join('\n'));
  try {
    await execute(blender, ['--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1',
      '--python', script, '--', input, output], { windowsHide: true, timeout: 120_000, maxBuffer: 2_000_000 });
    if ((await stat(output)).isFile()) return output;
  } catch { /* A failed conversion leaves the original model in the workbench. */ }
  throw issue('Blender 转换失败，请检查本机 Blender 能否打开这个 GLB。', 422);
}

function validateGlb(bytes) {
  try {
    const { doc } = readGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    if (doc.asset?.version === '2.0' && doc.meshes?.length &&
      [...(doc.buffers || []), ...(doc.images || [])].every(item =>
        item.uri === undefined || (typeof item.uri === 'string' && item.uri.startsWith('data:')))) return;
  } catch { /* Report the same supported input contract. */ }
  throw issue('请选择贴图与缓冲区都已内嵌的有效 GLB。', 422);
}

export function createConnector({ projects = findTuanjieProjects, blender = findBlender, convert = convertToFbx } = {}) {
  const jobs = new Map();
  let pin, pinUntil, session, nextPair = 0, receiving = false;

  async function projectFor(id) {
    const project = (await projects()).find(item => item.id === id);
    if (!project) throw issue('目标团结工程已关闭，请重新选择。', 409);
    return project;
  }

  async function importModel(job, executable, bytes, title) {
    let directory;
    try {
      directory = await mkdtemp(path.join(tmpdir(), 'FormLab-Tuanjie-'));
      const fbx = await convert(executable, directory, bytes);
      const project = await projectFor(job.projectId);
      Object.assign(job, await importTuanjieAsset(project, fbx, title, job.id), {
        state: 'indexing', written: Date.now(),
      });
      try {
        job.scene = await queueTuanjieSceneImport(project, job.assetPath, job.id);
        await focusTuanjie(project.pid);
      } catch (cause) {
        job.message = cause.status ? cause.message : '请在 Project 面板查看已写入的模型。';
      }
    } catch (cause) {
      job.state = 'failed';
      job.message = cause.status ? cause.message : '无法写入目标团结工程。';
    } finally {
      if (directory) await rm(directory, { recursive: true, force: true }).catch(() => {});
    }
  }

  async function view(job) {
    if (job.state === 'indexing') {
      const receipt = job.scene && (await readFile(job.scene.result, 'utf8').catch(() => '')).trim();
      const [state, sceneName] = (receipt || '').split('\n');
      if (state === 'placed' || state === 'placed-unframed') {
        job.state = 'placed';
        job.sceneName = sceneName;
      } else if (state === 'unreadable') {
        job.state = 'failed';
        job.message = '团结未能读取模型，请查看编辑器控制台。';
      } else if (receipt || Date.now() >= (job.scene?.expires ?? job.written + 20_000)) {
        const marker = await readFile(job.marker, 'utf8').catch(() => '');
        job.state = /^ModelImporter:/m.test(marker) ? 'asset-only' : 'written';
        job.message ||= '请在 Project 面板查看，可在退出预制体或运行模式后手动放入场景。';
      }
    }
    return { id: job.id, state: job.state, assetPath: job.assetPath, sceneName: job.sceneName, message: job.message };
  }

  return createServer(async (req, res) => {
    try {
      if (![host + ':' + port, 'localhost:' + port].includes(req.headers.host)) throw issue('仅允许本机连接。', 403);
      const url = new URL(req.url, 'http://' + host + ':' + port);
      if (req.method === 'GET' && url.pathname === '/connect' && !req.headers.origin) {
        if (!pin || Date.now() >= pinUntil) {
          pin = String(randomInt(100000, 1000000));
          pinUntil = Date.now() + 300_000;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
          'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'X-Frame-Options': 'DENY' });
        return res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>sd2 FormLab</title>' +
          '<h1>连接 sd2 FormLab</h1><p>把本机配对码填入工作台。配对码有效期为 5 分钟。</p><strong>' +
          pin + '</strong></html>');
      }
      if (req.headers.origin !== site) throw issue('请从 sd2 FormLab 发起连接。', 403);
      res.setHeader('Access-Control-Allow-Origin', site);
      res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') return res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'authorization, content-type, x-formlab-id, x-formlab-project, x-formlab-name',
      }).end();
      if (req.method === 'GET' && url.pathname === '/api/dcc/version') return response(res, { version: 'sd2-tuanjie-1' });
      if (req.method === 'POST' && url.pathname === '/api/dcc/pair') {
        if (Date.now() < nextPair) throw issue('请稍等几秒后再输入。', 429);
        nextPair = Date.now() + 3000;
        const value = (await readBody(req, 32)).toString().trim();
        if (!pin || Date.now() >= pinUntil) throw issue('配对码已过期，请刷新本机配对页。', 410);
        if (value !== pin) throw issue('配对码不匹配。', 401);
        pin = null;
        session = randomBytes(32).toString('hex');
        return response(res, { token: session });
      }
      if (!session || req.headers.authorization !== 'Bearer ' + session) throw issue('请先配对本机。', 401);
      if (req.method === 'GET' && url.pathname === '/api/dcc/projects') {
        const open = await projects();
        return response(res, { blender: !!(await blender()), projects: open.map(({ id, title, root }) =>
          ({ id, title: open.some(other => other.id !== id && other.title === title) ? root : title })) });
      }
      if (req.method === 'GET' && url.pathname === '/api/dcc/job') {
        const job = jobs.get(url.searchParams.get('id'));
        if (!job || job.session !== session) throw issue('没有找到原导入回执。', 404);
        return response(res, await view(job));
      }
      if (req.method !== 'POST' || url.pathname !== '/api/dcc/import') throw issue('找不到此功能。', 404);

      const id = req.headers['x-formlab-id'], projectId = req.headers['x-formlab-project'];
      if (typeof id !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(id) ||
        typeof projectId !== 'string' || !/^[\da-f]{24}$/.test(projectId) ||
        req.headers['content-type'] !== 'application/octet-stream') throw issue('导入参数无效。');
      if (receiving) throw issue('连接器正在接收模型，请稍后核对原导入。', 409);
      const pair = session;
      receiving = true;
      try {
        const bytes = await readBody(req, maxBytes);
        const digest = createHash('sha256').update(bytes).digest('hex');
        const prior = jobs.get(id);
        if (prior) {
          if (prior.session !== pair || prior.projectId !== projectId || prior.digest !== digest)
            throw issue('原编号已用于其他模型或工程。', 409);
          return response(res, await view(prior));
        }
        validateGlb(bytes);
        const title = decodeURIComponent(String(req.headers['x-formlab-name'] || 'Model')).slice(0, 80);
        if ([...jobs.values()].some(job => job.state === 'preparing')) throw issue('连接器正在处理另一模型。', 409);
        const executable = await blender();
        if (!executable) throw issue('GLB 转换需要安装本机 Blender。', 422);
        await projectFor(projectId);
        if (session !== pair) throw issue('本机配对已变化。', 401);
        const job = { id, session: pair, projectId, digest, state: 'preparing' };
        jobs.set(id, job);
        setTimeout(() => jobs.delete(id), 15 * 60_000).unref();
        void importModel(job, executable, bytes, title);
        return response(res, { id, state: job.state }, 202);
      } finally {
        receiving = false;
      }
    } catch (cause) {
      if (!res.headersSent) response(res, { error: cause.status ? cause.message : '连接器无法处理原导入。' }, cause.status || 500);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const connector = createConnector();
  connector.requestTimeout = 90_000;
  connector.listen(port, host, () => {
    const url = 'http://' + host + ':' + port + '/connect';
    console.log('FormLab 本机配对页 ' + url);
    if (process.platform === 'win32') {
      const executable = path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'rundll32.exe');
      const browser = spawn(executable, ['url.dll,FileProtocolHandler', url], {
        detached: true, windowsHide: true, stdio: 'ignore',
      });
      browser.on('error', () => console.log('请在浏览器中打开 ' + url));
      browser.unref();
    }
  });
}
