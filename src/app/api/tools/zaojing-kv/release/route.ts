import { NextRequest } from 'next/server';
import { kvUser, kvJson, kvFailure } from '@/lib/zaojing-kv/access';
import { readKvDocument, kvId } from '@/lib/zaojing-kv/store';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  try {
    const user = await kvUser(request), input = await request.json();
    await readKvDocument(user.id, 'batch', kvId(input.id));
    return kvJson({ id: input.id, retained: true });
  } catch (error) { return kvFailure(error); }
}
