import { NextRequest, NextResponse } from 'next/server';
import { kvFailure, kvJson, kvPrivateHeaders, kvUser } from '@/lib/zaojing-kv/access';
import { kvImageBytes, registerKvImage } from '@/lib/zaojing-kv/media';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const user = await kvUser(request), registered = await registerKvImage(user, await request.json());
    const { asset, bytes } = await kvImageBytes(user, registered.assetId, registered.referenceImageId);
    return kvJson({ ...registered, dataUrl: `data:${asset.mime_type};base64,${bytes.toString('base64')}` });
  }
  catch (error) { return kvFailure(error); }
}

export async function GET(request: NextRequest) {
  try {
    const user = await kvUser(request);
    const { asset, bytes } = await kvImageBytes(user, request.nextUrl.searchParams.get('id') || '', request.nextUrl.searchParams.get('referenceImageId') || undefined);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        ...kvPrivateHeaders,
        'Content-Type': asset.mime_type,
        ...(request.nextUrl.searchParams.has('download') ? { 'Content-Disposition': 'attachment; filename="zaojing-kv.png"' } : {}),
      },
    });
  } catch (error) { return kvFailure(error); }
}
