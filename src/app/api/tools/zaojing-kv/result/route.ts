import { NextRequest } from 'next/server';
import { kvUser, kvJson, kvFailure } from '@/lib/zaojing-kv/access';
import { activeKvBatches, kvBatchResult } from '@/lib/zaojing-kv/generation';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  try {
    const user = await kvUser(request), input = await request.json();
    if (input.action === 'active') return kvJson(await activeKvBatches(user, input.draftId));
    return kvJson(await kvBatchResult(user, input.id, { readOnly: input.readOnly === true }));
  } catch (error) { return kvFailure(error); }
}
