import { withBase } from '../lib/base';
// Small hand-drawn line icons used across the interface.
const base = {
  xmlns: 'http://www.w3.org/2000/svg',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

/* The site's own solid nav glyphs, copied path for path from its markup. */
const filled = {
  navCreate: 'M11.25 20v-7.25H4a.75.75 0 0 1 0-1.5h7.25V4a.75.75 0 0 1 1.5 0v7.25H20a.75.75 0 0 1 0 1.5h-7.25V20a.75.75 0 0 1-1.5 0',
  navHome:
    'M11.25 13.947a.75.75 0 0 1 1.5 0v5.603h5.083a1.917 1.917 0 0 0 1.917-1.917V9.324c0-.645-.325-1.247-.864-1.601L12.32 3.408a.58.58 0 0 0-.64 0L5.114 7.723c-.539.354-.864.956-.864 1.601v8.309c0 1.058.858 1.917 1.917 1.917h5.083zm10 3.686a3.417 3.417 0 0 1-3.417 3.417H6.167a3.417 3.417 0 0 1-3.417-3.417V9.324c0-1.15.579-2.223 1.54-2.855l6.565-4.315a2.08 2.08 0 0 1 2.29 0L19.71 6.47a3.42 3.42 0 0 1 1.54 2.855z',
  navProjects:
    'M20 11.404H4v5.846a2.25 2.25 0 0 0 2.25 2.25h11.5A2.25 2.25 0 0 0 20 17.25zm1.5 5.846A3.75 3.75 0 0 1 17.75 21H6.25a3.75 3.75 0 0 1-3.75-3.75v-12A2.25 2.25 0 0 1 4.75 3h4.6c.287 0 .569.07.822.205l2.015 1.072h7.063a2.25 2.25 0 0 1 2.25 2.25zM4 9.904h16V6.527a.75.75 0 0 0-.75-.75h-7.437L9.468 4.53A.25.25 0 0 0 9.35 4.5H4.75a.75.75 0 0 0-.75.75z',
  navSkills:
    'M19.25 3A2.77 2.77 0 0 1 22 5.75v1.5A2.75 2.75 0 0 1 19.25 10H18v8.252A2.75 2.75 0 0 1 15.252 21H5.783A2.784 2.784 0 0 1 3 18.218v-.468A2.75 2.75 0 0 1 5.75 15H6V5.746A2.744 2.744 0 0 1 8.75 3zM5.75 16.5c-.69 0-1.25.56-1.25 1.25v.468A1.28 1.28 0 0 0 5.783 19.5h7.02a2.7 2.7 0 0 1-.303-1.248v-.502c0-.69-.56-1.25-1.25-1.25zm3-12c-.333 0-.65.131-.884.364v.001c-.235.234-.366.55-.366.881V15h3.75A2.75 2.75 0 0 1 14 17.75v.502c0 .689.56 1.248 1.248 1.248h.004c.689 0 1.248-.56 1.248-1.248V5.75c0-.439.107-.866.303-1.25zm3.5 5.5a.75.75 0 0 1 0 1.5h-1.5a.75.75 0 0 1 0-1.5zm1-3a.75.75 0 0 1 0 1.5h-2.5a.75.75 0 0 1 0-1.5zm6-2.5A1.25 1.25 0 0 0 18 5.75V8.5h1.25c.69 0 1.25-.56 1.25-1.25v-1.5a1.27 1.27 0 0 0-1.25-1.25',
  navAssets:
    'M13.234 13.236a4.11 4.11 0 0 1 3.897 4.104l-.005.211a4.11 4.11 0 0 1-8.209 0l-.005-.21a4.11 4.11 0 0 1 4.11-4.11zm-.212 1.495a2.61 2.61 0 1 0 0 5.219 2.61 2.61 0 0 0 0-5.219m-8.51-8.495c.345-.126.73-.057 1.012.179l5.453 4.575c.28.236.414.604.35.966l-.032.133a1.03 1.03 0 0 1-.628.654L3.98 15.177l-.131.038c-.265.059-.542.01-.77-.135l-.111-.081a1.03 1.03 0 0 1-.352-.966l1.237-7.01c.064-.361.315-.662.66-.787m-.277 7.25 5.149-1.874-4.198-3.523zm9.53-10.649a1.03 1.03 0 0 1 .78-.102L20.5 4.33c.548.147.873.71.727 1.257l-1.596 5.955-.031.096a1.03 1.03 0 0 1-.447.528l-.091.046a1.03 1.03 0 0 1-.69.056l-5.954-1.595a1.03 1.03 0 0 1-.726-1.258l1.595-5.954c.07-.264.243-.488.479-.625m-.503 6.51 5.041 1.35 1.35-5.041-5.04-1.35z',
  navProfile:
    'M12 1.75a5.5 5.5 0 0 1 3.352 9.857 7.42 7.42 0 0 1 5.065 6.011l.325 2.276a.75.75 0 0 1-1.484.212l-.326-2.276a5.92 5.92 0 0 0-5.857-5.08h-2.15a5.92 5.92 0 0 0-5.858 5.08l-.325 2.276a.75.75 0 0 1-1.484-.212l.325-2.276a7.42 7.42 0 0 1 5.063-6.01A5.5 5.5 0 0 1 12 1.75m0 1.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
  navSchedules:
    'M20.5 12.3a8.5 8.5 0 1 0-17 0 8.5 8.5 0 0 0 17 0m-9.25-4.25a.75.75 0 0 1 1.5 0v3.94l2.53 2.53a.75.75 0 1 1-1.06 1.06l-2.75-2.75a.75.75 0 0 1-.22-.53zM4.47 2.02a.75.75 0 1 1 1.06 1.06l-3 3a.75.75 0 1 1-1.06-1.06zm14 0a.75.75 0 0 1 1.06 0l3 3a.75.75 0 1 1-1.06 1.06l-3-3a.75.75 0 0 1 0-1.06M22 12.3c0 5.523-4.477 10-10 10s-10-4.477-10-10 4.477-10 10-10 10 4.477 10 10',
  navArti:
    'M18.469 6.75a2.25 2.25 0 0 0-2.25-2.25H7.78a2.25 2.25 0 0 0-2.25 2.25v3.5a2.25 2.25 0 0 0 2.25 2.25h8.438a2.25 2.25 0 0 0 2.25-2.25zm-.969 7.024c-.4.146-.831.226-1.281.226H7.78c-.45 0-.881-.08-1.281-.226V15a5.5 5.5 0 1 0 11 0zM8 9.25v-1.5a.75.75 0 0 1 1.5 0v1.5a.75.75 0 1 1-1.5 0m6.5 0v-1.5a.75.75 0 0 1 1.5 0v1.5a.75.75 0 0 1-1.5 0m5.469 1c0 .968-.367 1.85-.969 2.515v1.175l1.78 1.78a.75.75 0 1 1-1.06 1.06l-.791-.79a7 7 0 0 1-13.859 0l-.79.79a.75.75 0 1 1-1.06-1.06L5 13.94v-1.175a3.74 3.74 0 0 1-.969-2.515v-3.5A3.75 3.75 0 0 1 7.781 3h3.469V1.75a.75.75 0 0 1 1.5 0V3h3.469a3.75 3.75 0 0 1 3.75 3.75z',
};

export function NavGlyph({ name, size = 18 }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path fill="currentColor" fillOpacity="0.9" d={filled[name]} />
    </svg>
  );
}

export function Icon({ name, size = 20, strokeWidth, className }) {
  const p = { ...base, width: size, height: size, 'aria-hidden': true };
  if (strokeWidth) p.strokeWidth = strokeWidth;
  if (className) p.className = className;
  return <svg {...p}>{shapes[name] || shapes.dot}</svg>;
}

export function LogoGlyph({ size = 26 }) {
  return <img src={withBase('/icon.png')} width={size} height={size} alt="" draggable={false} />;
}

const shapes = {
  arrowLeft: <path d="M20 12H4m7-7-7 7 7 7" />,
  dot: <circle cx="12" cy="12" r="6" />,
  plus: (
    <>
      <path d="M12 5v14M5 12h14" />
    </>
  ),
  panel: (
    <>
      <rect x="3" y="4.6" width="18" height="14.8" rx="2.6" />
      <path d="M9.4 4.6v14.8" />
    </>
  ),
  home: (
    <>
      <path d="M4 10.5 12 3.8l8 6.7V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />
    </>
  ),
  folder: (
    <>
      <path d="M3.5 8.2c0-1 .8-1.8 1.8-1.8h3.3l1.6 2h8.5c1 0 1.8.8 1.8 1.8v7.3c0 1-.8 1.8-1.8 1.8H5.3c-1 0-1.8-.8-1.8-1.8z" />
    </>
  ),
  skills: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.6" />
      <rect x="13" y="4" width="7" height="7" rx="3.5" />
      <rect x="4" y="13" width="7" height="7" rx="3.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.6" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M4.5 17.5 9.8 12l3.4 3.2 2.6-2.4 3.7 3.6" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8.4" r="3.6" />
      <path d="M4.8 20c.6-3.6 3.5-5.6 7.2-5.6s6.6 2 7.2 5.6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M12 7.6V12l3 2" />
    </>
  ),
  chat: (
    <>
      <path d="M4.5 11.2c0-3.4 3.2-6 7.5-6s7.5 2.6 7.5 6-3.2 6-7.5 6c-.9 0-1.8-.1-2.6-.4L5 19l1.2-2.7a5.6 5.6 0 0 1-1.7-5.1z" />
    </>
  ),
  chevronDown: <path d="m6 9.5 6 6 6-6" />,
  chevronRight: <path d="m9.5 6 6 6-6 6" />,
  chevronUp: <path d="m6 14.5 6-6 6 6" />,
  close: (
    <>
      <path d="M6 6l12 12M18 6 6 18" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.3" />
      <path d="m16 16 4 4" />
    </>
  ),
  sendUp: <path d="M12 19V5m0 0-6 6m6-6 6 6" />,
  spark: (
    <path d="M12 3.2 13.9 9l5.8 1.9-5.8 1.9L12 18.6l-1.9-5.8L4.3 10.9 10.1 9z" />
  ),
  play: <path d="M8.5 5.5v13l10-6.5z" />,
  brush: (
    <>
      <path d="M15.5 4.8 19 8.3 10 17.3l-4.2.7.7-4.2z" />
      <path d="m13.6 6.7 3.5 3.5" />
    </>
  ),
  imageGen: (
    <>
      <rect x="3.5" y="5.5" width="12" height="13" rx="2.5" />
      <path d="M15.5 9.5H18a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-6" />
      <path d="m6 15 2.6-2.5 2.9 2.7" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3.5 8.2 4.2L12 12 3.8 7.7z" />
      <path d="m4.5 12.4 7.5 3.9 7.5-3.9M4.5 16.6l7.5 3.9 7.5-3.9" />
    </>
  ),
  /* the four small glyphs floating at the canvas's bottom-right */
  stack: (
    <>
      <path d="M12 6 20 9.6 12 13.2 4 9.6z" />
      <path d="M4 13.2 12 16.8 20 13.2" />
      <path d="M4 16.8 12 20.4 20 16.8" />
    </>
  ),
  cardDot: (
    <>
      <path d="M14 4.5H7.6a2.6 2.6 0 0 0-2.6 2.6v9.8a2.6 2.6 0 0 0 2.6 2.6h5" />
      <path d="M14 4.5 19.4 9.9v3.1" />
      <path d="M14 4.5v3.7a1.7 1.7 0 0 0 1.7 1.7h3.7" />
      <circle cx="16.4" cy="16.4" r="2.5" />
    </>
  ),
  scissors: (
    <>
      <circle cx="6.5" cy="17.5" r="2.5" />
      <circle cx="6.5" cy="6.5" r="2.5" />
      <path d="M8.6 8.4 19 18M8.6 15.6 19 6" />
    </>
  ),
  expand: <path d="M20 9V4h-5M4 15v5h5M20 4l-6 6M4 20l6-6" />,
  download: (
    <>
      <path d="M12 4v10m0 0 4-4m-4 4-4-4M5 19h14" />
    </>
  ),
  eye: (
    <>
      <path d="M2.8 12S6 6.2 12 6.2 21.2 12 21.2 12 18 17.8 12 17.8 2.8 12 2.8 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  comment: (
    <>
      <path d="M4.5 6.8A2.3 2.3 0 0 1 6.8 4.5h10.4a2.3 2.3 0 0 1 2.3 2.3v7.4a2.3 2.3 0 0 1-2.3 2.3H10l-4 3.5v-3.5H6.8a2.3 2.3 0 0 1-2.3-2.3z" />
    </>
  ),
  cursor: <path d="M5.5 4.2 19 11.4l-5.6 1.5-2.2 5.4z" />,
  grid: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.4" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.4" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.4" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.4" />
    </>
  ),
  /* the welcome tour's four solid row glyphs (document, connector,
     the Youdooart mark and a 2x2 of squares), as the original draws them */
  quadGrid: (
    <>
      <rect x="4.2" y="4.2" width="7.2" height="7.2" rx="1.2" fill="currentColor" stroke="none" />
      <rect x="12.6" y="4.2" width="7.2" height="7.2" rx="1.2" fill="currentColor" stroke="none" />
      <rect x="4.2" y="12.6" width="7.2" height="7.2" rx="1.2" fill="currentColor" stroke="none" />
      <rect x="12.6" y="12.6" width="7.2" height="7.2" rx="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="2.8" width="10" height="18.4" rx="2.6" />
      <path d="M10.6 18.4h2.8" />
    </>
  ),
  bolt: <path d="M13 3 6 13h5l-1 8 7-10h-5z" />,
  /* the canvas topbar's solid glyphs, as the original draws them */
  fanBlades: (
    <g>
      <path
        d="M3.3 10.4 9.4 13.4 3.3 16.6Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <rect
        x="11.3"
        y="2.9"
        width="8.6"
        height="8.8"
        rx="2.6"
        fill="currentColor"
        stroke="none"
        transform="rotate(12 15.6 7.3)"
      />
      <circle cx="12" cy="16.1" r="3.9" fill="currentColor" stroke="none" />
    </g>
  ),
  boxSpark: (
    <g>
      <rect x="3.4" y="9.3" width="15.3" height="11.4" rx="2.4" fill="currentColor" stroke="none" />
      <rect x="8.3" y="12.4" width="5.7" height="2.3" rx="1.15" fill="#fff" stroke="none" />
      <path d="M12.7 2.4v5.6M9.7 5.2h6" strokeWidth="1.9" />
      <rect x="6.1" y="4.2" width="2.2" height="2.2" rx="0.7" fill="currentColor" stroke="none" />
      <rect x="16.6" y="6.4" width="1.9" height="3.2" rx="0.95" fill="currentColor" stroke="none" />
    </g>
  ),
  recycle: (
    <g>
      <path d="M7.4 6.4a8.6 8.6 0 0 0-3.5 7.6" strokeWidth="1.7" />
      <path d="M13.6 6.4a8.6 8.6 0 0 1 3.5 7.6" strokeWidth="1.7" />
      <path d="M6.9 19.2q4.4 1.4 8 0" strokeWidth="1.7" />
      <rect x="6.8" y="2.7" width="7.6" height="6.4" rx="2.4" fill="currentColor" stroke="none" />
      <rect x="1.6" y="13.8" width="6.2" height="6.2" rx="2.2" fill="currentColor" stroke="none" />
      <rect x="15" y="13.8" width="6.2" height="6.2" rx="2.2" fill="currentColor" stroke="none" />
    </g>
  ),
  pageTile: (
    <>
      <rect x="2.6" y="2.6" width="18.8" height="18.8" rx="4.4" />
      <rect x="9.3" y="9.3" width="2.2" height="2.2" rx="0.6" fill="currentColor" stroke="none" />
      <rect x="12.5" y="9.3" width="2.2" height="2.2" rx="0.6" fill="currentColor" stroke="none" />
      <rect x="9.3" y="12.5" width="2.2" height="2.2" rx="0.6" fill="currentColor" stroke="none" />
      <rect x="12.5" y="12.5" width="2.2" height="2.2" rx="0.6" fill="currentColor" stroke="none" />
    </>
  ),
  chatPlus: (
    <>
      <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
      <path d="M8 12h8M12 8v8" />
    </>
  ),
  /* the floating toolbar above a selected canvas image */
  quickEdit: (
    <>
      <rect x="3.4" y="4.4" width="12.6" height="15.2" rx="3.2" />
      <path d="M19.2 9.2v5.6M16.4 12h5.6" />
    </>
  ),
  splitLayers: (
    <>
      <path d="m12 3.6 8.3 4.3L12 12.2 3.7 7.9z" />
      <path d="M3.7 12.1 12 16.4l8.3-4.3" />
      <path d="M3.7 16.3 12 20.6l8.3-4.3" />
    </>
  ),
  cutoutPerson: (
    <>
      <path
        d="M8.5 3.2H6a2.8 2.8 0 0 0-2.8 2.8v2.5M15.5 3.2H18A2.8 2.8 0 0 1 20.8 6v2.5M8.5 20.8H6A2.8 2.8 0 0 1 3.2 18v-2.5M15.5 20.8H18a2.8 2.8 0 0 0 2.8-2.8v-2.5"
        strokeDasharray="2.4 2.4"
      />
      <circle cx="12" cy="10.1" r="2.1" />
      <path d="M8.7 16.9c.6-2.1 1.8-3.1 3.3-3.1s2.7 1 3.3 3.1" />
    </>
  ),
  hd: (
    <>
      <rect x="2.7" y="5.9" width="18.6" height="12.2" rx="3.2" />
      <text
        x="12"
        y="14.6"
        textAnchor="middle"
        fontSize="7.2"
        fontWeight="700"
        fill="currentColor"
        stroke="none"
        letterSpacing="0.2"
      >
        HD
      </text>
    </>
  ),
  ellipsis: (
    <>
      <circle cx="5.6" cy="12" r="1.45" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.45" fill="currentColor" stroke="none" />
      <circle cx="18.4" cy="12" r="1.45" fill="currentColor" stroke="none" />
    </>
  ),
  paperPlane: (
    <>
      <path d="M21 3 10.6 13.4" />
      <path d="M21 3l-6.3 18-3.7-7.9L3 9.3z" />
    </>
  ),
  lock: (
    <>
      <rect x="4.8" y="10.3" width="14.4" height="10.2" rx="2.4" />
      <path d="M8 10.3V7.7a4 4 0 0 1 8 0v2.6" />
    </>
  ),
  lockOpen: (
    <>
      <rect x="4.8" y="10.3" width="14.4" height="10.2" rx="2.4" />
      <path d="M8 10.3V7.7a4 4 0 0 1 7.5-2" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M4.2 4.2 19.8 19.8" />
      <path d="M9.6 5.5c.8-.2 1.6-.3 2.4-.3 6 0 9.2 6.8 9.2 6.8a17 17 0 0 1-2.6 3.7" />
      <path d="M6.5 7.4A16.4 16.4 0 0 0 2.8 12s3.2 6.8 9.2 6.8c1.4 0 2.6-.3 3.8-.9" />
      <path d="M9.7 9.9a3.2 3.2 0 0 0 4.4 4.4" />
    </>
  ),
};
