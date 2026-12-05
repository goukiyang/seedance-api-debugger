import { parseStoryShots, storyGenerationPrompt as baseStoryGenerationPrompt, STORY_WORKFLOW_LIMITS, type StoryShot } from '@/lib/story-workflow';
import type { PickerItem } from '@/lib/assets/picker-types';
import { normalizeCanvasReferences } from '@/lib/canvas-references';

export type StoryNode = { id: string; type: string; x: number; y: number; data: Record<string, unknown> };
export type StoryCanvas = { context?: { project_id?: string; video_card_id?: string }; canvas: {
  nodes: StoryNode[]; connections: { from: string; to: string }[]; selectedNodeId?: string | null; [key: string]: unknown;
}; [key: string]: unknown };

type VideoSettings = { model?: string; provider?: string; ratio?: string; resolution?: string; generateAudio?: boolean };

export function storyGenerationPrompt(shot: StoryShot, kind: 'image' | 'video'): string {
  const prompt = baseStoryGenerationPrompt(shot, kind);
  const dialogue = kind === 'video' && shot.dialogue.trim();
  return dialogue && !prompt.includes(`对白：${dialogue}`) ? [prompt, `对白：${dialogue}`].filter(Boolean).join('\n') : prompt;
}

export function recoverStoryShots(content: string): StoryShot[] {
  const fenced = /^\s*```(?:json)?\s*\n([\s\S]*?)\n\s*```\s*$/i.exec(content);
  if (fenced) return parseStoryShots(fenced[1]);
  if (content.length > STORY_WORKFLOW_LIMITS.textInterfaceChars) throw Error('返回稿过长，请按镜头分段整理');
  const timed = Array.from(content.matchAll(/^[ \t]*(?:[-*][ \t]*)?(\d{1,2}):([0-5]\d)[ \t]*[-–—~至][ \t]*(\d{1,2}):([0-5]\d)[ \t]*(?:\/|[:：])?[ \t]*/gm));
  const shots = timed.map((mark, index) => {
    const end = Number(mark[3]) * 60 + Number(mark[4]), start = Number(mark[1]) * 60 + Number(mark[2]);
    const description = content.slice(mark.index! + mark[0].length, timed[index + 1]?.index ?? content.length).trim();
    return { id: `shot-${index + 1}`, title: `镜头 ${index + 1}`, description, dialogue: '',
      imagePrompt: description, videoPrompt: description, durationSeconds: end - start };
  });
  return parseStoryShots(JSON.stringify({ shots }));
}

export function storyVideoReferences(items: Array<PickerItem | undefined>) {
  const references = new Map<string, PickerItem>();
  for (const item of items) {
    if (!item) continue;
    if (item.type !== 'image' || item.unavailableReason || !item.referenceImageId) {
      throw Error(`「${item.fileName || '镜头原图'}」未关联为可用参考，请重新选择`);
    }
    const key = item.assetId || item.referenceImageId;
    if (!references.has(key)) references.set(key, item);
  }
  return Array.from(references.values());
}

export function storyVideoDifferences(graph: StoryCanvas, node: StoryNode, shot: StoryShot, references: PickerItem[], settings: VideoSettings) {
  const changes: string[] = [];
  const savedSettings = (node.data.videoSettings || {}) as VideoSettings & { duration?: number };
  if (node.data.prompt !== shot.videoPrompt) changes.push('视频要求或台词');
  if (Number(savedSettings.duration) !== shot.durationSeconds) changes.push('时长');
  if (savedSettings.model !== settings.model || savedSettings.provider !== settings.provider
    || savedSettings.ratio !== settings.ratio || savedSettings.resolution !== settings.resolution
    || Boolean(savedSettings.generateAudio) !== Boolean(settings.generateAudio)) changes.push('生成规格');
  const stored = normalizeCanvasReferences(node.data.canvas_references);
  const linked = graph.canvas.connections.filter(edge => edge.to === node.id).flatMap(edge => {
    const source = graph.canvas.nodes.find(candidate => candidate.id === edge.from);
    return source && ['image', 'video', 'audio'].includes(source.type) ? [source] : [];
  });
  const expected = references.map(item => item.referenceImageId);
  const actual = stored?.items.map(item => item.kind === 'image' && item.role === 'reference' ? item.referenceImageId : item.kind)
    ?? linked.map(source => source.data.referenceImageId);
  const imported = node.data.planReferences as Array<{ kind?: string; assetId?: string; referenceImageId?: string }> | undefined;
  if (expected.length !== actual.length || expected.some((id, index) => id !== actual[index])
    || linked.some(source => !actual.includes(source.data.referenceImageId as string))
    || imported?.some(item => (item.kind && item.kind !== 'image') || !references.some(reference =>
      item.assetId ? item.assetId === reference.assetId : item.referenceImageId === reference.referenceImageId))
    || node.data.mode !== (references.length ? 'image-to-video' : 'text-to-video')) changes.push('参考素材或生成方式');
  return changes;
}

export function attachStoryVideo(graph: StoryCanvas, sourceId: string, shot: StoryShot, ordinal: number,
  references: PickerItem[], videoId: string, imageIds: string[], sourceRevision: number, settings: VideoSettings = {}, replace = false): void {
  const source = graph.canvas.nodes.find(node => node.id === sourceId && ['text', 'script'].includes(node.type));
  if (!source) throw Error('故事源节点已不存在，未创建媒体节点');
  const previous = graph.canvas.nodes.find(node => node.id === videoId);
  if (previous && (!replace || previous.type !== 'video')) throw Error('本次媒体节点已存在，请打开画布核对');
  if (references.length !== imageIds.length || new Set(imageIds).size !== imageIds.length
    || imageIds.includes(videoId) || graph.canvas.nodes.some(node => imageIds.includes(node.id))) throw Error('参考节点编号冲突，请重新打开画布');
  if (!shot.videoPrompt.trim() || !Number.isInteger(shot.durationSeconds) || shot.durationSeconds < 1 || shot.durationSeconds > 15) throw Error('视频要求或时长无效');
  storyVideoReferences(references);
  const typedReferences = normalizeCanvasReferences({ version: 1, items: references.map((reference, index) => ({
    kind: 'image', role: 'reference', assetId: reference.assetId || undefined,
    referenceImageId: reference.referenceImageId, sourceNodeId: imageIds[index],
  })) });
  // Reserve the engine's largest card/control footprint; never move existing work.
  const left = Math.max(source.x + 760, ...graph.canvas.nodes.map(node => node.x + 760));
  const top = source.y + ordinal * 1100;
  const video = previous || { id: videoId, type: 'video', x: left + (references.length ? 760 : 0), y: top,
    data: { generationStatus: 'idle' } as Record<string, unknown> };
  if (previous) {
    const oldLinks = new Set(graph.canvas.nodes.filter(node => ['image', 'video', 'audio'].includes(node.type)).map(node => node.id));
    graph.canvas.connections = graph.canvas.connections.filter(edge => edge.to !== videoId || !oldLinks.has(edge.from));
    delete video.data.promptMentions;
  } else {
    graph.canvas.nodes.push(video);
    graph.canvas.connections.push({ from: sourceId, to: videoId });
  }
  Object.assign(video.data, { title: shot.title, prompt: shot.videoPrompt, description: shot.description,
    mode: references.length ? 'image-to-video' : 'text-to-video',
    videoSettings: { ...settings, duration: shot.durationSeconds },
    storySource: { nodeId: sourceId, shotId: shot.id, sourceRevision },
    canvas_references: typedReferences, planReferences: [] });
  references.forEach((reference, index) => {
    const imageId = imageIds[index];
    let a = reference.width || 0, b = reference.height || 0;
    const knownSize = Number.isInteger(a) && Number.isInteger(b) && a > 0 && b > 0;
    if (knownSize) while (b) [a, b] = [b, a % b];
    graph.canvas.nodes.push({ id: imageId, type: 'image', x: previous ? left : video.x - 760, y: video.y + index * 425,
      data: { title: `${shot.title} · ${reference.fileName || `参考图 ${index + 1}`}`, description: reference.fileName,
        source: 'reference_image', assetId: reference.assetId || null,
        imageSettings: knownSize ? { ratio: `${reference.width! / a}:${reference.height! / a}`, size: `${reference.width}x${reference.height}` } : { ratio: 'auto', size: '' },
        referenceImageId: reference.referenceImageId, width: reference.width, height: reference.height,
        originalUrl: reference.originalUrl, imageUrl: reference.originalUrl,
        previewImage: reference.thumbnailUrl || reference.originalUrl, generationStatus: 'idle' } });
    graph.canvas.connections.push({ from: imageId, to: videoId });
  });
  graph.canvas.selectedNodeId = videoId;
}
