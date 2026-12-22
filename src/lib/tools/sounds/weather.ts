// Only rewrite complete weather requests. Preserve other events, sequencing and negation.
const phrases = [
  ['after', /^(?:雨后|雨过天晴|雨停后|暴风雨后|暴雨过后|大雨过后|风雨过后)$/, 'rain storm aftermath'],
  ['light', /^(?:小雨|轻雨|微雨|毛毛雨|细雨|蒙蒙细雨|淅淅沥沥的小雨)$/, 'light rain drizzle'],
  ['storm', /^(?:暴风雨|狂风暴雨|风雨交加|疾风骤雨|狂风骤雨|强风暴雨|(?:大风|狂风|强风)(?:伴随|和|加)?(?:大雨|暴雨))$/, 'heavy rain strong wind'],
  ['heavy', /^(?:大雨|暴雨|倾盆大雨|大雨倾盆|瓢泼大雨|滂沱大雨|大雨滂沱|强降雨)$/, 'heavy rain downpour'],
] as const;

export function weatherIntent(q: string) {
  const phrase = q.replace(/\s+/g, '').replace(/^(?:正在下的|正在下|持续的)/, '').replace(/(?:的声音|声|音效)$/, '');
  return phrases.find(([,pattern]) => pattern.test(phrase));
}

type Hit = { path: string };
type Page = {items: Hit[]; nextOffset: number | null; offset: number; has_more: boolean; skipped?: number};

function relevance(kind: string, item: Hit) {
  const title = item.path.split('/').pop()!.toLowerCase().replace(/[_-]+/g, ' ');
  const after = /雨后|雨停|雨过|过后|\b(?:aftermath|after (?:the )?(?:rain|storm)|post storm)\b/.test(title);
  if (kind === 'after') return Number(after);
  if (after) return -2;
  const light = /小雨|细雨|较小|毛毛雨|\b(light|drizzle|sparse|gentle)\b/.test(title);
  const heavy = /暴雨|暴风雨|大雨|雨声?大|雨天\d* 大|\b(heavy|torrential|downpour|pouring)\b/.test(title);
  if (kind === 'light') return light ? 1 : heavy ? -1 : 0;
  if (light) return -1;
  const wind = /风|\b(wind|winds|gusts?|windy)\b/.test(title);
  return Number(heavy) + Number(kind === 'storm' && wind);
}

// Use one fixed candidate window regardless of the client's page size.
// The upstream cursor also counts unmapped assets, so retain it at the boundary.
export function weatherPage(page: Page, q: string, offset: number, limit: number) {
  const intent = weatherIntent(q);
  if (!intent) return page;
  const [kind,, semantic] = intent;
  const queryInfo = { original: q, semantic, reordered: offset < 50 };
  if (offset >= 50) return { ...page, queryInfo };
  const ranked = [...page.items].sort((a,b) => relevance(kind,b) - relevance(kind,a));
  const end = offset + limit;
  const nextOffset = end < ranked.length ? end : page.nextOffset;
  return { ...page, queryInfo, offset, items: ranked.slice(offset,end), nextOffset, has_more: nextOffset != null };
}
