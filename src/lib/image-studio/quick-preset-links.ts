export const quickPresetKey = (moduleId: string) => `studio_quick_presets_v1:${moduleId}`;

export function decodeQuickPresetIds(value: string | undefined, ownerId: string): string[] | null {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (parsed?.ownerId !== ownerId || !Array.isArray(parsed.ids)
      || parsed.ids.some((id: unknown) => typeof id !== 'string')) return null;
    return parsed.ids;
  } catch { return null; }
}
