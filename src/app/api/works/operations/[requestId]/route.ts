import { endWorkOperation, readWorkOperation, workApiError, workApiUser, workJson, workJsonBody } from '@/lib/works/operations';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request, { params }: { params: { requestId: string } }) {
  try {
    const user = await workApiUser(request);
    return workJson({ viewerId: user.id, operation: await readWorkOperation(user, params.requestId) });
  } catch (error) { return workApiError(error, 'read'); }
}

export async function POST(request: Request, { params }: { params: { requestId: string } }) {
  try {
    const user = await workApiUser(request);
    const body = await workJsonBody(request);
    const operation = await endWorkOperation(user, params.requestId, { viewerId: body.viewerId, workId: body.workId });
    return workJson({ viewerId: user.id, operation });
  } catch (error) { return workApiError(error); }
}
