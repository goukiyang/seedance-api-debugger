export function workRevalidationParams(query: string, atHead: boolean, windowToken?: string, anchorId?: string) {
  const params = new URLSearchParams(query);
  // Paging retains its window. Returning to the head admits newly visible works.
  if (!atHead && windowToken && anchorId) {
    params.set('window', windowToken);
    params.set('anchor', anchorId);
  }
  return params;
}
