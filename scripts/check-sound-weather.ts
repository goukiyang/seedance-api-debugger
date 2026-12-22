import assert from 'node:assert/strict';
import { weatherIntent, weatherPage } from '../src/lib/tools/sounds/weather';

const items = ['rain storm aftermath', 'light rain', 'wind', 'heavy rain strong wind', 'heavy rain']
  .map(path => ({ path }));
const page = { items, offset: 0, has_more: true, nextOffset: 50, skipped: 45 };
for (const [q, first] of [
  ['狂风暴雨', 3], ['暴风雨', 3], ['瓢泼大雨', 3], ['小雨', 1], ['雨后', 0],
] as const) {
  const firstPage = weatherPage(page, q, 0, 2);
  assert.equal(firstPage.items[0], items[first]);
  const tail = weatherPage(page, q, firstPage.nextOffset!, 3);
  assert.equal(tail.nextOffset, 50);
  assert.deepEqual([...firstPage.items, ...tail.items], weatherPage(page, q, 0, 50).items);
  assert.deepEqual(weatherPage(page, q, 50, 5).items, items);
}
for (const q of ['只有风没有雨', '狂风暴雨中的脚步', '小雨转暴雨', '没有大雨', '风暴过后的人群']) {
  assert.equal(weatherIntent(q), undefined);
  assert.equal(weatherPage(page, q, 0, 5), page);
}
assert.ok(!weatherIntent('狂风暴雨')![2].includes('thunder'));
