import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { restoreStudioBrandColors } from '../src/lib/image-studio/brand-color';
import { prepareStudioTaskDelivery } from '../src/lib/image-studio/output';
import { replaceStudioGreenPlates } from '../src/lib/image-studio/green-plate';

const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
async function rgba(bytes: Buffer) {
  return sharp(bytes).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}

async function main() {
  const [fixturesArg, resultArg] = process.argv.slice(2);
  assert(fixturesArg && resultArg, 'Usage: node --import tsx scripts/studio-green-plate-check.ts FIXTURE_DIRECTORY NEW_OUTPUT.png');
  const fixtures = path.resolve(fixturesArg), output = path.resolve(resultArg);
  const [input, expected, symbol, lockup] = await Promise.all(['green2.png', 'expected2.png', 'asset_K.png', 'asset_poster.jpg']
    .map(name => readFile(path.join(fixtures, name))));
  const before = await rgba(input), reference = await rgba(expected);
  const { width, height } = before.info;
  assert.deepEqual([reference.info.width, reference.info.height], [width, height]);
  const result = await replaceStudioGreenPlates(input, async () => ({ symbol, lockup }));
  assert.equal(result.plates, 8);
  const after = await rgba(result.bytes);
  const graded = Buffer.from(before.data);
  assert(restoreStudioBrandColors(graded));
  assert(restoreStudioBrandColors(reference.data));

  const nearPlate = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (before.data[i + 1] - Math.max(before.data[i], before.data[i + 2]) <= 75) continue;
      for (let dy = -10; dy <= 10; dy++) {
        if (y + dy < 0 || y + dy >= height) continue;
        const spread = 10 - Math.abs(dy);
        nearPlate.fill(1, (y + dy) * width + Math.max(0, x - spread), (y + dy) * width + Math.min(width, x + spread + 1));
      }
    }
  }
  const inks = ['7502fd', '1a1917', 'ffffff'].map(hex => ({ color: Buffer.from(hex, 'hex'), count: 0 }));
  let outsideChanges = 0, leftoverGreen = 0, referenceError = 0, compared = 0;
  for (let i = 0; i < nearPlate.length; i++) {
    const j = i * 4;
    if (!nearPlate[i]) outsideChanges += Number(!graded.subarray(j, j + 4).equals(after.data.subarray(j, j + 4)));
    if (nearPlate[i]) {
      for (let channel = 0; channel < 3; channel++) referenceError += Math.abs(reference.data[j + channel] - after.data[j + channel]);
      compared += 3;
      if (before.data[j + 1] - Math.max(before.data[j], before.data[j + 2]) > 75) {
        for (const ink of inks) ink.count += Number(after.data.subarray(j, j + 3).equals(ink.color));
      }
    }
    leftoverGreen += Number(after.data[j + 1] - Math.max(after.data[j], after.data[j + 2]) > 75);
  }
  assert.equal(outsideChanges, 0);
  assert(inks.every(ink => ink.count > 100), 'The fixture contains the exact purple, black, and white inks');
  assert.equal(leftoverGreen, 0, 'The fixture has no green placeholder pixels after replacement');
  const meanReferenceError = referenceError / compared;
  assert(meanReferenceError < 24, `Mean RGB error near plates: ${meanReferenceError}`);
  const box = { x0: 498, y0: 1066, x1: 659, y1: 1168 };
  let boxPurple = 0, boxGreen = 0;
  for (let y = box.y0; y < box.y1; y++) for (let x = box.x0; x < box.x1; x++) {
    const i = (y * width + x) * 4;
    if (before.data[i + 1] - Math.max(before.data[i], before.data[i + 2]) <= 75) continue;
    boxGreen++;
    if (after.data[i + 2] > after.data[i] + 25 && after.data[i] > after.data[i + 1] + 15) boxPurple++;
  }
  assert(boxPurple > boxGreen / 2, 'The lower purple box kept its purple surface');

  const purpleBox = await sharp({ create: { width: 260, height: 180, channels: 3, background: '#ffdb20' } })
    .composite([
      { input: { create: { width: 145, height: 88, channels: 3, background: '#7022cd' } }, left: 58, top: 51 },
      { input: { create: { width: 113, height: 56, channels: 3, background: '#00ff00' } }, left: 74, top: 67 },
      { input: { create: { width: 29, height: 35, channels: 3, background: '#bf3030' } }, left: 112, top: 88 },
      { input: { create: { width: 40, height: 40, channels: 3, background: '#eaa92f' } }, left: 10, top: 10 },
    ]).png().toBuffer();
  const rebuilt = await replaceStudioGreenPlates(purpleBox, async () => ({ symbol, lockup }));
  const synthetic = (await rgba(rebuilt.bytes)).data;
  const syntheticPixel = (x: number, y: number) => Array.from(synthetic.subarray((y * 260 + x) * 4, (y * 260 + x) * 4 + 3));
  assert.equal(rebuilt.plates, 1);
  assert.deepEqual(syntheticPixel(76, 69), [117, 2, 253], 'Close purple face wins over the larger yellow wall');
  assert.deepEqual(syntheticPixel(6, 6), [253, 241, 3]);
  assert.deepEqual(syntheticPixel(62, 58), [117, 2, 253]);
  assert.deepEqual(syntheticPixel(26, 26), [234, 169, 47], 'Orange-yellow fabric is preserved during grading');
  assert.deepEqual(syntheticPixel(128, 101), [191, 48, 48], 'Foreground occlusion stays in front of the logo');

  const scratch = await mkdtemp(path.join(tmpdir(), 'sd2-green-plate-'));
  const restore = process.cwd();
  try {
    process.chdir(scratch);
    await mkdir('public/uploads/assets', { recursive: true });
    const storeFixture = async (name: string, bytes: Buffer) => {
      const original_url = `/uploads/assets/${name}`;
      await writeFile(`public${original_url}`, bytes);
      return { original_url, owner_id: 'author', hash: sha(bytes), file_size: bytes.length };
    };
    const task = { id: 'green-plate-check', owner_id: 'test-owner', snapshot_json: JSON.stringify({ greenPlate: {
      version: 1, symbol: await storeFixture('symbol.png', symbol), lockup: await storeFixture('lockup.jpg', lockup),
    } }) };
    const validation = { width, height, originalFormat: 'png', storedFormat: 'png' };
    const lease = async () => {};
    const delivered = await prepareStudioTaskDelivery(input, input, task, validation, lease);
    assert.equal(delivered.hash, sha(result.bytes));
    assert.deepEqual(await readFile(path.join('public', delivered.original_url)), result.bytes);
    const originalFile = path.join('storage/studio-billing', task.id, `green-plate-original-${sha(input)}.png`);
    assert.deepEqual(await readFile(originalFile), input);

    const disabled = await prepareStudioTaskDelivery(input, input, { ...task, id: 'old', snapshot_json: 'null' }, validation, lease);
    assert.equal(disabled.hash, sha(input));
    const noPlate = await replaceStudioGreenPlates(expected, async () => { throw new Error('A scene without plates must not load logos'); });
    assert.equal(noPlate.plates, 0);
    assert.deepEqual((await rgba(noPlate.bytes)).data, reference.data);
    const colorOnly = await prepareStudioTaskDelivery(expected, expected, {
      ...task, id: 'color-only',
    }, validation, lease);
    assert.equal(colorOnly.hash, sha(noPlate.bytes));
    assert.deepEqual(await readFile(path.join('storage/studio-billing/color-only', `green-plate-original-${sha(expected)}.png`)), expected);

    const raincoat = await sharp({ create: { width: 80, height: 80, channels: 3, background: '#eaa92f' } }).png().toBuffer();
    const preserved = await replaceStudioGreenPlates(raincoat, async () => { throw new Error('No-plate result must not load logos'); });
    assert.strictEqual(preserved.bytes, raincoat);
    const originalJpeg = await sharp(raincoat).jpeg().toBuffer();
    const unedited = await prepareStudioTaskDelivery(originalJpeg, raincoat, { ...task, id: 'jpeg' },
      { width: 80, height: 80, originalFormat: 'jpeg', storedFormat: 'png' }, lease);
    assert.equal(unedited.mime_type, 'image/jpeg');
    assert.equal(unedited.hash, sha(originalJpeg));
  } finally {
    process.chdir(restore);
    await rm(scratch, { recursive: true, force: true });
  }

  await writeFile(output, result.bytes, { flag: 'wx' });
  console.log(JSON.stringify({ plates: result.plates, outsideChanges, meanReferenceError, originalBytesPreserved: true, colorOnlyOriginalPreserved: true, uneditedBytePassthrough: true, output }));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
