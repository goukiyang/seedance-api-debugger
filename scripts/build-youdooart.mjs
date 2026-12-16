import { build } from 'esbuild';

// Keep workbench CSS and React root out of the SD2 shell.
await build({
  entryPoints: ['resources/youdooart/main.jsx'],
  outfile: 'public/youdooart/workspace.js',
  bundle: true,
  minify: true,
  jsx: 'automatic',
  target: 'es2020',
  define: { 'process.env.NODE_ENV': '"production"' },
  external: ['/youdooart/fonts/*'],
});
