import { stat } from 'node:fs/promises';
import { privateMediaPath } from '@/lib/customer-api/private-media';
import { privateFileResponse } from '@/lib/customer-api/file-response';
import { apiError } from '@/lib/customer-api/auth';
import { authenticateModel3DRunner, runnerInput } from '@/lib/model3d/runner';
import { authorizedImageResponse } from '@/lib/media/authorized-image-response';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, { params }: { params: { taskId: string; assetId: string } }) {
  try {
    const { kind, secret } = await authenticateModel3DRunner(request);
    const asset = await runnerInput(params.taskId, params.assetId, new URL(request.url).searchParams, secret, kind);
    const privatePath = await privateMediaPath(asset.original_url!);
    const response = privatePath
      ? await privateFileResponse(request, privatePath, (await stat(privatePath)).size, asset.mime_type || 'image/png')
      : await authorizedImageResponse(request, asset.original_url!, 'original', asset.mime_type || 'image/png');
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.append('Vary', 'Authorization');
    return response;
  } catch (error) { return apiError(error); }
}
