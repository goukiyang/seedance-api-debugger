import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const powershell = () => path.join(process.env.SystemRoot || 'C:/Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
const issue = (message, status) => Object.assign(new Error(message), { status });

export async function findTuanjieProjects() {
  if (process.platform !== 'win32') return [];
  const command = [
    '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8',
    '$rows=@(Get-CimInstance -ClassName Win32_Process -Filter "Name=\'Tuanjie.exe\'" -ErrorAction Stop | Select-Object ProcessId,CommandLine)',
    'ConvertTo-Json -InputObject $rows -Compress',
  ].join('; ');
  let processes;
  try {
    const { stdout } = await execute(powershell(), ['-NoProfile', '-NonInteractive', '-Command', command],
      { windowsHide: true, timeout: 6000, maxBuffer: 1_000_000 });
    processes = JSON.parse(stdout);
  } catch {
    throw issue('无法读取团结编辑器的工程列表。请用当前 Windows 用户重新启动 FormLab 连接器。', 503);
  }
  return openTuanjieProjects(processes);
}

export async function openTuanjieProjects(processes) {
  const projects = new Map();
  for (const { ProcessId: pid, CommandLine: cmd } of processes) {
    if (!Number.isSafeInteger(pid) || typeof cmd !== 'string' ||
        /(?:^|\s)-(?:batchmode|importworker|assetimportworker)(?=\s|$)|\s-name\s+"?AssetImportWorker/i.test(cmd)) continue;
    const flag = /(?:^|\s)-(?:projectpath|createproject)(?:\s+|=)(?:"([^"]+)"|([^\s"]+))/i.exec(cmd);
    const location = flag?.[1] || flag?.[2];
    if (!location || !path.isAbsolute(location)) continue;
    const root = await realpath(location).catch(() => null);
    if (!root) continue;
    const [assets, version] = await Promise.all([
      lstat(path.join(root, 'Assets')).catch(() => null),
      stat(path.join(root, 'ProjectSettings', 'ProjectVersion.txt')).catch(() => null),
    ]);
    if (!assets?.isDirectory() || !version?.isFile()) continue;
    const canonical = process.platform === 'win32' ? root.toLowerCase() : root;
    if (projects.has(canonical)) continue;
    const id = createHash('sha256').update(canonical + '\0' + pid).digest('hex').slice(0, 24);
    projects.set(canonical, { id, pid, title: path.basename(root), root });
  }
  return [...projects.values()].sort((a, b) => a.title.localeCompare(b.title, 'zh-CN') || a.root.localeCompare(b.root));
}

async function requireProjectDirectory(directory, create = true) {
  let info = await lstat(directory).catch((cause) => {
    if (cause.code !== 'ENOENT') throw cause;
    return null;
  });
  if (!info) {
    if (!create) throw issue('该团结工程的 Assets 目录已不存在。', 409);
    await mkdir(directory).catch((cause) => { if (cause.code !== 'EEXIST') throw cause; });
    info = await lstat(directory);
  }
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw issue('工程中有同名文件或目录链接，无法使用 Assets/FormLab/Imported。', 409);
  }
}

export async function importTuanjieAsset(project, source, title, jobId) {
  const stem = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/[. ]+$/g, '').trim().slice(0, 64).toWellFormed() || 'Model';
  const subfolder = stem + '-' + jobId.slice(0, 8);
  const base = path.join(project.root, 'Assets');
  const formlab = path.join(base, 'FormLab');
  const imported = path.join(formlab, 'Imported');
  await requireProjectDirectory(base, false);
  for (const directory of [formlab, imported]) await requireProjectDirectory(directory);
  const directory = path.join(imported, subfolder);
  await mkdir(directory);
  const filename = subfolder + '.fbx';
  const final = path.join(directory, filename);
  const staging = path.join(directory, '.formlab-uploading');
  try {
    await copyFile(source, staging);
    await rename(staging, final);
  } finally { await rm(staging, { force: true }); }
  return { assetPath: ['Assets', 'FormLab', 'Imported', subfolder, filename].join('/'), marker: final + '.meta' };
}

export async function queueTuanjieSceneImport(project, assetPath, jobId) {
  const editor = path.join(project.root, 'Assets', 'FormLab', 'Editor');
  const library = path.join(project.root, 'Library');
  await requireProjectDirectory(editor);
  await requireProjectDirectory(library);
  const queue = path.join(library, 'FormLabSceneImport');
  await requireProjectDirectory(queue);
  const helper = path.join(editor, 'FormLabSceneImport.cs');
  const source = await readFile(new URL('./FormLabSceneImport.cs', import.meta.url), 'utf8');
  try {
    await writeFile(helper, source, { flag: 'wx' });
  } catch (cause) {
    if (cause.code !== 'EEXIST') throw cause;
    const info = await lstat(helper);
    if (!info.isFile() || info.isSymbolicLink() || (await readFile(helper, 'utf8')).replace(/\r\n/g, '\n') !== source.replace(/\r\n/g, '\n')) {
      throw issue('工程中的 FormLab 场景导入脚本与当前连接器版本不一致。', 409);
    }
  }
  const expires = Date.now() + 90_000;
  const stage = path.join(queue, jobId + '.uploading');
  const request = path.join(queue, jobId + '.request');
  try {
    await writeFile(stage, [project.pid, expires, assetPath].join('\n'), { flag: 'wx' });
    await rename(stage, request);
  } finally { await rm(stage, { force: true }); }
  return { request, result: path.join(queue, jobId + '.result'), expires };
}

export async function focusTuanjie(pid) {
  if (process.platform !== 'win32' || !Number.isSafeInteger(pid)) return;
  const command = '(New-Object -ComObject WScript.Shell).AppActivate(' + pid + ') | Out-Null';
  await execute(powershell(), ['-NoProfile', '-NonInteractive', '-Command', command],
    { windowsHide: true, timeout: 2500 }).catch(() => {});
}
