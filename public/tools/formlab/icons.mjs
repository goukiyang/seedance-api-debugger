const paths = {
  mirror: 'M12 3v2m0 3v2m0 3v2m0 3v2M3.5 6.5v11l5-5.5zM20.5 6.5v11l-5-5.5z',
  'flip-y': 'M3 12h2m3 0h2m3 0h2m3 0h2M6.5 3.5h11L12 9zM6.5 20.5h11L12 15z',
  resize: 'M13 5h6v6M19 5l-9 9m0-5v5h5M8 5H5v14h14v-3',
  unlink: 'm3 3 18 18M10 14l-1 1m-3-3-2 2a4 4 0 0 0 6 6l3-3m-2-10 3-3a4 4 0 0 1 6 6l-1 1',
  'v-guide': 'M4 4h16v16H4zM12 4v16',
  'h-guide': 'M4 4h16v16H4zM4 12h16',
  lasso: 'M6 16c-3-1-4-4-2-7s6-5 10-5c5 0 8 3 7 7s-6 7-11 7c-4 0-6-2-5-4s5-2 5 1c0 4-3 6-6 6',
  cursor: 'M5 3l14 10-7 1.2-3.3 6.6z',
  hand: 'M7 12V7a1.5 1.5 0 0 1 3 0v4-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7c0 4-2 6-5 6h-2c-2 0-3.5-1.2-5-3L3.5 13a1.5 1.5 0 0 1 2.4-1.7L8 14',
  cut: 'M8.5 8.5l11 11M8.5 15.5L20 4M10 12l2 2 M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm0 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  crop: 'M6 3v13a2 2 0 0 0 2 2h13M3 6h13a2 2 0 0 1 2 2v13',
  image: 'M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 5M16 8h.01',
  pencil: 'M4 16L16 4l4 4L8 20l-5 1zM14 6l4 4',
  stack: 'M12 3l9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5',
  cube: 'M12 2.5l9 5v9l-9 5-9-5v-9zM3.5 7.7l8.5 5 8.5-5M12 12.7v8.5',
  views: 'M3 7h5v12H3zM10 4h5v15h-5zM17 9h4v10h-4z',
  sliders: 'M4 6h3m4 0h9M4 12h9m4 0h3M4 18h5m4 0h7M7 4v4m6 2v4m-4 2v4',
  download: 'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4',
  upload: 'M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  chev: 'm9 5 7 7-7 7',
  down: 'm6 9 6 6 6-6',
  folder: 'M3 6h6l2 2h10v11H3z',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  wand: 'm4 19 10-10 3 3L7 22zM15 3l.9 2.8L19 7l-3.1 1.1L15 11l-1-2.9L11 7l3-1.2zM5 5v4M3 7h4M19 15v4m-2-2h4',
  route: 'M5 4h4v4H5zM15 3h5v5h-5zM15 16h5v5h-5zM7 8v7a3 3 0 0 0 3 3h5M9 6h6',
  history: 'M3 9a9 9 0 1 1 1 9M3 4v5h5M12 7v6l3 2',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  'eye-off': 'M3 3l18 18M10 5.2c.7-.1 1.3-.2 2-.2 6 0 10 7 10 7a18 18 0 0 1-2.4 3.2M6.3 6.3C3.5 8.3 2 12 2 12s4 7 10 7c1.9 0 3.7-.7 5.2-1.7M10 10a2.8 2.8 0 0 0 4 4',
  fit: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  undo: 'M9 4 4 9l5 5M5 9h9a6 6 0 0 1 0 12',
  redo: 'm15 4 5 5-5 5m4-5h-9a6 6 0 0 0 0 12',
  check: 'm4 12 5 5L20 6',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 6v6l3.5 2',
  x: 'M5 5l14 14M19 5 5 19',
  link: 'm9 14 6-6M6 12l-2 2a4 4 0 0 0 6 6l3-3m-2-10 3-3a4 4 0 0 1 6 6l-2 2',
  chip: 'M6 6h12v12H6zM9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4M10 10h4v4h-4z',
  file: 'M5 3h9l5 5v13H5zM14 3v6h5',
  dots: 'M4 12h.1m7.8 0h.1m7.8 0h.1',
  scan: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5M6 12h12',
  bolt: 'm13 2-9 12h7l-1 8 10-13h-8z',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 9a3 3 0 0 1 6 0c0 2-3 2-3 5m0 3h.01',
  trash: 'M4 6h16m-13 0 1 15h8l1-15m-8 0V3h6v3',
  refresh: 'M20 9a8 8 0 0 0-14-4L3 8m0-5v5h5m-4 7a8 8 0 0 0 14 4l3-3m0 5v-5h-5',
  diamond: 'M12 2l9 10-9 10-9-10zM3 12h18',
  list: 'M8 6h12M8 12h12M8 18h12M3 6h.1M3 12h.1M3 18h.1',
  search: 'M15.5 15.5 21 21M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z',
  menu: 'M3 6h18M3 12h18M3 18h18',
  keyboard: 'M2 5h20v14H2zM5 9h2m2 0h2m2 0h2m2 0h2m-14 4h2m2 0h6m2 0h2',
  box: 'M4 5h16v14H4zM4 9h16',
  target: 'M3 12h4m10 0h4M12 3v4m0 10v4M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
};
export function icon(name, size = 18) {
  return (
    '<svg aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    (paths[name] || paths.box) +
    '"/></svg>'
  );
}
export const logo =
  '<svg class="brandmark" aria-hidden="true" viewBox="0 0 36 36" fill="none"><path d="m18 2 15 8.4-15 8.5L3 10.4z" fill="#d6caff"/><path d="m3 12.8 13.8 7.8v6.6L3 19.4z" fill="#ab8df8"/><path d="m19.1 20.6 13.9-7.8v6.6l-13.9 7.8z" fill="#795ce9"/><path d="m3 22.1 13.8 7.8v4.4L3 26.5z" fill="#8c71ea"/><path d="M19.1 29.9 33 22.1v4.4l-13.9 7.8z" fill="#bda5ff"/></svg>';
export const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
