import { NextRequest, NextResponse } from 'next/server';
import { kvUser, kvFailure } from '@/lib/zaojing-kv/access';
import { kvPackageFile } from '@/lib/zaojing-kv/runtime';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export async function GET(request: NextRequest, { params }: { params: { path: string[] } }) {
  try {
    await kvUser(request);
    const name = params.path.join('/'), bytes = await kvPackageFile(name);
    const types: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'application/javascript; charset=utf-8', mjs: 'application/javascript; charset=utf-8',
      css: 'text/css; charset=utf-8', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', wasm: 'application/wasm', onnx: 'application/octet-stream', txt: 'text/plain; charset=utf-8' };
    return new NextResponse(new Uint8Array(bytes), { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff',
      'Content-Type': types[name.split('.').pop()!] || 'application/octet-stream',
      'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'" } });
  } catch (error) { return kvFailure(error); }
}
