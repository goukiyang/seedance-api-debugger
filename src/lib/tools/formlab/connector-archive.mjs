import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { zipFiles } from '../../../../public/tools/formlab/zip.mjs';

const directory = path.join(process.cwd(), 'src/lib/tools/formlab/connector');
const scripts = ['Start-FormLab-Connector.cmd', 'formlab-tuanjie-connector.mjs',
  'tuanjie-projects.mjs', 'FormLabSceneImport.cs'];

export async function downloadTuanjieConnector() {
  const files = await Promise.all(scripts.map(async name => {
    const content = await readFile(path.join(directory, name), 'utf8');
    return { name, blob: new Blob([name.endsWith('.cmd') ? content.replace(/\r?\n/g, '\r\n') : content]) };
  }));
  const glb = await readFile(path.join(process.cwd(), 'public/tools/formlab/glb-container.mjs'));
  files.push({ name: 'glb-container.mjs', blob: new Blob([glb]) });
  return new Response(await zipFiles(files), { headers: {
    'Content-Type': 'application/zip',
    'Content-Disposition': 'attachment; filename="FormLab-Tuanjie-Connector.zip"',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  } });
}
