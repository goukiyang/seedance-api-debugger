import { NextRequest } from 'next/server';
import { kvUser, kvJson, kvFailure } from '@/lib/zaojing-kv/access';
import { kvBatchResult } from '@/lib/zaojing-kv/generation';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  try {
    const user = await kvUser(request), input = await request.json();
    
    return kvJson(await kvBatchResult(user, input.id));
  } catch (error) { return kvFailure(error); }
}
