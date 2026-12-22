import { NextRequest } from 'next/server';
import { kvFailure, kvJson, kvUser } from '@/lib/zaojing-kv/access';
import { kvLibrary } from '@/lib/zaojing-kv/library';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try { return kvJson(await kvLibrary(await kvUser(request), await request.json())); }
  catch (error) { return kvFailure(error); }
}
