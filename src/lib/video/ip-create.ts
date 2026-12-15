import { authorizeLocalReferenceVideos, planReferenceVideoDelivery, prepareReferenceVideoDelivery, type AuthorizedLocalReferenceVideo, type ReferenceVideoDelivery } from '@/lib/provider/reference-video-delivery.server';
import { stageReferenceImageDelivery, prepareReferenceImageDelivery, referenceImageSignedUrlsSupported } from '@/lib/provider/reference-image-delivery.server';
import { randomUUID } from 'node:crypto';
import { CUSTOMER_API_REQUEST_PREFIX } from '@/lib/customer-api/auth';
import { assertVideoPromptGroupSurface, VideoPromptGroupError } from '@/lib/video/prompt-groups';
import { resolveVideoPromptGroups } from '@/lib/video/prompt-groups.server';
import { protectVideoPromptGroupTask } from '@/lib/video/prompt-group-execution.server';
import { isPrivatePromptError } from '@/lib/security/private-prompts.server';
import { videoReferenceImageInputs, resolveVideoCharacterReferences, orderedVideoImageUrls, validateOrderedImagePrompt } from '@/lib/character-assets/video-reference.server';
import { CreationError, isCreationV2 } from '@/lib/creation/contract';
import { assertVideoCreationReady } from '@/lib/creation/context';
import { acceptVideoCreationIntent } from '@/lib/creation/intents';
import { enqueueVideoFeishuNotification } from '@/lib/video/feishu-notification';
import { linkPromptOptimization } from '@/lib/ai-skills/prompt-optimization';
import { VideoFeishuError } from '@/lib/video/feishu-contract';
import { videoFeishuErrorText } from '@/lib/video/feishu-errors';
import { assertLegacyCreationSourceLocks } from '@/lib/creation/lineage';
import { isActiveBranchStatus } from '@/lib/video-branches';
import { NextRequest, NextResponse } from 'next/server';
import { parseVideoPromptGroupRefs } from '@/lib/video/prompt-groups';
import { compileCanvasVideoPrompt } from '@/lib/canvas-video-prompt';
import { restoreCanvasVideoBatchCreate, assertCanvasVideoAdmission, bindCanvasVideoBatchTask,
  assertCanvasVideoBatchDedupe, recordCanvasVideoBatchRejection, canvasVideoBatchTaskResponse,
  CanvasVideoBatchError, type CanvasVideoAdmission } from '@/lib/canvas-video-batches-guards';
import { assertCanvasPromptCompatibility } from '@/lib/canvas-prompt-compatibility';
import { parseCanvasPromptMentions, compileCanvasPromptReferences, CanvasPromptReferenceError } from '@/lib/canvas-prompt-references';
import { resolveImageInputUrls } from '@/lib/assets/original-image-input';
import { Prisma } from '@prisma/client';
import path from 'path';
import fs from 'fs';
import { prisma } from '@/lib/prisma';
import { inheritUsageAttribution, recordUsageAttribution } from '@/lib/admin/usage-attribution';
import { assertMultiviewRequestFence } from '@/lib/video/multiview-request-receipt';
import { errorJson } from '@/lib/auth/api-helpers';
import type { IpApiAdmission } from '@/lib/customer-api/admission';
import { CustomerApiError } from '@/lib/customer-api/auth';
import { quoteVideoPricing, requireVideoPricingRevision, assertVideoPricingAcceptance, publicVideoPricing, videoPricingError, type VideoPricingQuote } from '@/lib/pricing/video';
import { videoPricingBusinessFingerprint } from '@/lib/pricing/video-context';
import { generationRequestFingerprint } from '@/lib/template-studio-video-fingerprint';
import { applyCanvasReferenceInputs, resolveCanvasReferenceInputs } from '@/lib/canvas-reference-inputs';
import { bindRoleMediaTask, roleMediaFingerprint } from '@/lib/canvas-roles/media-bindings';
import { addAssetToWorkspace, getOrCreateWorkspace } from '@/lib/assets/workspace';
import { validatePromptReferences, renderPromptWithAssets } from '@/lib/assets/collection';
import { createTaskSnapshot } from '@/lib/assets/snapshot';
import {
  SEEDANCE_2_5_IP_MODEL_ID,
  seedanceRatioFollowsFirstFrame,
  seedanceVideoMaxDuration,
} from '@/lib/provider/seedance-models';
import {
  isVolcengineIpModelId,
  volcengineIpModelResolutions,
} from '@/lib/integrations/volcengine-ip-models';
import {
  exceedsGenerationPromptLimit,
  GENERATION_PROMPT_LIMIT_MESSAGE,
  generationPromptLimitMessage,
} from '@/lib/prompt/limits';
import {
  VOLCENGINE_IP_VIDEO_PROVIDER,
  VolcengineIpConfigurationError,
  VolcengineIpRequestError,
  buildVolcengineIpCreatePayload,
  assertPrivateVolcengineIpDestination,
  createVolcengineIpVideoTask,
  safeVolcengineIpUserMessage,
  volcengineIpLocalReferenceTransport,
  volcengineIpSafeErrorDiagnostic,
} from '@/lib/provider/volcengine-ip';
import { readAuthorizedLocalReferenceOriginal, type AuthorizedImage } from '@/lib/provider/reference-image-transport';
import { siteUploadPathFromUrl } from '@/lib/assets/site-url';
import {
  PROVIDER_REFERENCE_IMAGE_MAX_PIXELS,
  ensureProviderSafeReferenceImageUrl,
  getProviderSafeImageResizeDimensions,
  isProviderReferenceImageSizeError,
  providerReferenceImageSizeMessage,
} from '@/lib/provider/reference-image-safety';
import {
  validateSeedanceReferenceMediaPreflight,
  seedanceReferenceMediaCapabilities,
  type SeedanceReferenceMediaItem,
} from '@/lib/provider/reference-media-policy';
import { probeIpReferenceMedia } from '@/lib/provider/ip-reference-media-metadata';
import { validateRequestCostCeiling } from '@/lib/provider/seedance-video-edit';
import {
  getVolcengineIpApiSettings,
  isVolcengineIpApiReady,
} from '@/lib/integrations/volcengine-ip';
import { AuthError, type SessionUser } from '@/lib/auth/session';
import { getProjectForGeneration, assertCanViewTask } from '@/lib/projects/permissions';
import { assertCanGenerateInVideoCard } from '@/lib/video-cards/permissions';
import { assertProjectActiveInTransaction } from '@/lib/projects/permissions';
import { assertCanEditCanvasDocument } from '@/lib/canvas-documents';
import { hasCodexApiAuthSignal, prepareCodexVideoCreation, type GenerationRequestSource } from '@/lib/integrations/codex';
import {
  createProviderApiRequest,
  markProviderApiRequestAccepted,
  markProviderApiRequestFailed,
  recordTaskCostEstimate,
  recordTaskCostSettlement,
} from '@/lib/costs/ledger';
import {
  assertCanUseReferenceImage,
  getAuthorizedReferenceImagesForUse,
  uniquePreserveOrder,
} from '@/lib/reference-albums/permissions';
import {
  ensureWorkspaceImageAssetsHaveReferenceImages,
  importReferenceImageUrlsToSite,
  ReferenceImportError,
} from '@/lib/assets/reference-import';
import { ensureSiteAssetPublicUrl, sameOriginPublicUrlForLocalUpload } from '@/lib/assets/site-upload';
import { isPubliclyReachableUrl } from '@/lib/assets/public-storage';
import { allocateTaskCredits, settleTaskCredits } from '@/lib/credits/policy';
import {
  allocateProjectTaskBudget,
  settleProjectTaskBudget,
  shouldBillProjectBudget,
} from '@/lib/projects/budget';
import { consumeApprovalForTask, findUsableApproval } from '@/lib/approvals';
import { notifyProjectOwner } from '@/lib/notifications';
import { evaluatePaidGenerationGuard, paidGenerationGuardError } from '@/lib/tasks/paid-generation-guard';
import { startTaskLocalization } from '@/lib/video/task-localization-runner';
import { apiVideoCallbackUrl } from '@/lib/customer-api/recovery';
import type { CreateVideoInput, GenerationMode, VideoResolution, VideoDuration } from '@/types';

const VALID_GENERATION_MODES: GenerationMode[] = [
  'all_in_one_reference',
  'first_last_frame',
  'smart_multi_frame',
];
const VALID_RATIOS = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'];
const VALID_RESOLUTIONS = ['480p', '720p', '1080p'];
const RATIO_DIMENSIONS: Record<string, [number, number]> = {
  '21:9': [21, 9],
  '16:9': [16, 9],
  '4:3': [4, 3],
  '1:1': [1, 1],
  '3:4': [3, 4],
  '9:16': [9, 16],
};

function imageMatchesRatio(width: number, height: number, ratio: string) {
  const dimensions = RATIO_DIMENSIONS[ratio];
  return Boolean(dimensions && Math.abs(width * dimensions[1] - height * dimensions[0]) <= Math.max(...dimensions));
}

function cleanSourceMetadata(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const source = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of ['source', 'canvas_document_id', 'canvas_node_id', 'mode']) {
    const raw = source[key];
    if (typeof raw === 'string' && raw.trim()) result[key] = raw.trim().slice(0, 240);
  }
  return result;
}

function cleanClientName(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 80) : null;
}

function parseJsonRecord(value: string | null | undefined) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function normalizeReferenceMediaUrlList(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean);
}

function firstNonPublicReferenceMediaUrl(urls: string[]) {
  return urls.find((url) => !isPubliclyReachableUrl(url)) || null;
}

function safeUrlHost(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return 'invalid-url';
  }
}

function inferMimeTypeFromUrl(url: string | null | undefined) {
  if (!url) return null;
  const pathname = url.split('?')[0]?.toLowerCase() || '';
  if (pathname.endsWith('.mp4')) return 'video/mp4';
  if (pathname.endsWith('.mov')) return 'video/quicktime';
  if (pathname.endsWith('.webm')) return 'video/webm';
  if (pathname.endsWith('.mp3')) return 'audio/mpeg';
  if (pathname.endsWith('.wav')) return 'audio/wav';
  if (pathname.endsWith('.ogg')) return 'audio/ogg';
  if (pathname.endsWith('.jpg') || pathname.endsWith('.jpeg')) return 'image/jpeg';
  if (pathname.endsWith('.png')) return 'image/png';
  if (pathname.endsWith('.webp')) return 'image/webp';
  return null;
}

function seedanceImageItemsFromUrls(
  preparedImages: PreparedRefImage[],
  imageUrls: string[],
): SeedanceReferenceMediaItem[] {
  const preparedByUrl = new Map(preparedImages.map((image) => [image.originalUrl, image]));
  return imageUrls.map((url, index) => {
    const prepared = preparedByUrl.get(url) ?? null;
    return {
      url,
      index,
      name: prepared?.name || `图片${index + 1}`,
      width: prepared?.width ?? null,
      height: prepared?.height ?? null,
    };
  });
}

function seedanceMediaItemsFromUrls(
  kind: 'video' | 'audio',
  urls: string[],
): SeedanceReferenceMediaItem[] {
  return urls.map((url, index) => ({
    url,
    index,
    name: `${kind === 'video' ? '视频' : '音频'}${index + 1}`,
  }));
}

function buildReferenceMediaFailureSummary(input: {
  preparedImages: PreparedRefImage[];
  imageUrls: string[];
  referenceVideoUrls: string[];
  referenceAudioUrls: string[];
}) {
  const preparedImageByUrl = new Map(input.preparedImages.map((image) => [image.originalUrl, image]));
  return {
    images: {
      count: input.imageUrls.length,
      items: input.imageUrls.slice(0, 20).map((url, index) => {
        const prepared = preparedImageByUrl.get(url) ?? null;
        return {
          index,
          name: prepared?.name || `图片${index + 1}`,
          host: safeUrlHost(url),
          width: prepared?.width ?? null,
          height: prepared?.height ?? null,
          source_type: prepared?.sourceType ?? null,
          resized: Boolean(prepared?.providerSafeResize),
        };
      }),
    },
    videos: {
      count: input.referenceVideoUrls.length,
      items: input.referenceVideoUrls.slice(0, 20).map((url, index) => ({
        index,
        host: safeUrlHost(url),
        mime_type: inferMimeTypeFromUrl(url),
      })),
    },
    audios: {
      count: input.referenceAudioUrls.length,
      items: input.referenceAudioUrls.slice(0, 20).map((url, index) => ({
        index,
        host: safeUrlHost(url),
        mime_type: inferMimeTypeFromUrl(url),
      })),
    },
  };
}

type IpIdempotentTask = {
  id: string;
  provider: string | null;
  local_status: string;
  estimated_cost: number | null;
  frozen_cost: number | null;
  created_at: Date;
  source_type: string | null;
  source_label: string | null;
  source_request_id: string | null;
  provider_task_id: string | null;
  error_code: string | null;
  params_json: string | null;
  project_id: string | null;
  video_card_id: string | null;
  template_id: string | null;
  agent_run_id: string | null;
  selected_agent_plan_key: string | null;
  billing_scope: string | null;
  billing_account_id: string | null;
};

function ipDeduplicatedTaskResponse(existing: IpIdempotentTask) {
  return NextResponse.json({
    id: existing.id,
    status: existing.local_status,
    provider_task_id: existing.provider_task_id,
    error_code: existing.error_code,
    submission_unconfirmed: existing.error_code === 'IP_SUBMISSION_UNCONFIRMED',
    estimated_cost: existing.estimated_cost,
    frozen_cost: existing.frozen_cost,
    created_at: existing.created_at,
    deduplicated: true,
    source_type: existing.source_type,
    source_label: existing.source_label,
    source_request_id: existing.source_request_id,
    project_id: existing.project_id,
    video_card_id: existing.video_card_id,
    template_id: existing.template_id,
    agent_run_id: existing.agent_run_id,
    selected_agent_plan_key: existing.selected_agent_plan_key,
    billing_scope: existing.billing_scope,
    billing_account_id: existing.billing_account_id,
  });
}

function isPrismaUniqueConstraintError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function ipIdempotencyDecision(
  existing: IpIdempotentTask,
  requestFingerprint: string,
  videoCardId: string | null,
): 'deduplicated' | 'provider_mismatch' | 'video_card_mismatch' | 'legacy_unverifiable' | 'payload_mismatch' {
  if (existing.provider !== VOLCENGINE_IP_VIDEO_PROVIDER) return 'provider_mismatch';
  if (existing.video_card_id && existing.video_card_id !== videoCardId) return 'video_card_mismatch';
  const savedFingerprint = parseJsonRecord(existing.params_json)?.request_fingerprint;
  if (typeof savedFingerprint !== 'string' || !savedFingerprint) return 'legacy_unverifiable';
  return savedFingerprint === requestFingerprint ? 'deduplicated' : 'payload_mismatch';
}

function ipIdempotencyConflict(existing: IpIdempotentTask, decision: Exclude<ReturnType<typeof ipIdempotencyDecision>, 'deduplicated'>) {
  const conflict = {
    provider_mismatch: {
      code: 'IDEMPOTENCY_PROVIDER_MISMATCH',
      message: '同一个请求号已绑定到其他生成服务，不能用于 IP 生成。',
    },
    video_card_mismatch: {
      code: 'IDEMPOTENCY_VIDEO_CARD_MISMATCH',
      message: '同一个请求号已绑定其他视频卡，请查询已有任务，不要用该请求号重新提交。',
    },
    legacy_unverifiable: {
      code: 'IDEMPOTENCY_LEGACY_UNVERIFIABLE',
      message: '已找到同请求号的历史任务，但缺少内容指纹。请先查询该任务状态，不要盲目重新提交。',
    },
    payload_mismatch: {
      code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
      message: '同一个请求号已对应不同模型或生成参数。请查询已有任务；如确需再生成，应由用户明确发起新请求。',
    },
  }[decision];
  return NextResponse.json({ ...conflict, error: conflict.code, existing_task_id: existing.id }, { status: 409 });
}

function hasUnsupportedIpTaskMode(body: Record<string, unknown>) {
  const hasValue = (value: unknown) => value !== undefined && value !== null && value !== false && value !== '';
  if (body.draft === true || (body.draft !== undefined && body.draft !== null && typeof body.draft !== 'boolean' && hasValue(body.draft))) {
    return 'IP 生成暂不支持 Draft，请移除 Draft 参数后再提交。';
  }
  if (hasValue(body.draft_task_id) || hasValue(body.provider_draft_task_id) || hasValue(body.source_draft_task_id)) {
    return 'IP 生成暂不支持从 Draft 升级，请移除 Draft 参数后再提交。';
  }
  const omniReferenceTaskType = body.omni_reference_task_type;
  if (omniReferenceTaskType !== undefined && omniReferenceTaskType !== 'reference') {
    if (omniReferenceTaskType === 'edit') return 'IP 生成暂不支持视频编辑，请移除编辑参数后再提交。';
    if (omniReferenceTaskType === 'extend') return 'IP 生成暂不支持视频延长，请移除延长参数后再提交。';
    return 'IP 生成仅支持 omni_reference_task_type=reference；如使用普通生成，请省略此参数。';
  }
  if (hasValue(body.seedance_edit_reference) || body.video_edit === true) {
    return 'IP 生成暂不支持视频编辑，请移除编辑参数后再提交。';
  }
  const taskType = String(body.task_type || '').toLowerCase();
  if (taskType === 'draft') {
    return 'IP 生成暂不支持 Draft，请移除 Draft 参数后再提交。';
  }
  if (taskType === 'edit') {
    return 'IP 生成暂不支持视频编辑，请移除编辑参数后再提交。';
  }
  const extensionKeys = ['extend', 'extension', 'extend_task_id', 'extension_task_id', 'extend_video_id', 'extension_video_id', 'extend_video_url', 'extension_video_url'];
  if (extensionKeys.some((key) => hasValue(body[key])) || ['extend', 'extension'].includes(taskType)) {
    return 'IP 生成暂不支持视频延长，请移除延长参数后再提交。';
  }
  return null;
}

function volcengineProviderErrorMessage(error: unknown) {
  if (error instanceof VolcengineIpConfigurationError) {
    return '请先在 API 整合页配置并启用火山 IP 生成 API';
  }
  if (error instanceof VolcengineIpRequestError) {
    return error.normalized.userMessage;
  }
  return safeVolcengineIpUserMessage(
    error instanceof Error ? error.message : null,
    '火山 IP 调用异常',
  ) || '火山 IP 调用异常';
}

function volcengineProviderErrorCode(error: unknown) {
  if (error instanceof VolcengineIpConfigurationError) {
    return error.code;
  }
  if (error instanceof VolcengineIpRequestError) {
    return error.normalized.code;
  }
  return 'PROVIDER_CREATE_FAILED';
}

function volcengineProviderHttpStatus(error: unknown) {
  if (error instanceof VolcengineIpConfigurationError) return 500;
  if (error instanceof VolcengineIpRequestError) {
    switch (error.normalized.category) {
      case 'auth':
        return 401;
      case 'permission':
        return 403;
      case 'quota':
        return 402;
      case 'rate_limit':
        return 429;
      case 'content_safety':
      case 'asset':
        return 400;
      case 'provider':
      case 'network':
        return 502;
      default:
        return error.statusCode && error.statusCode >= 400 && error.statusCode < 500
          ? error.statusCode
          : 502;
    }
  }
  return 502;
}

export async function createIpVideo(request: NextRequest, user: SessionUser,
  requestSource: GenerationRequestSource | (Omit<GenerationRequestSource, 'source_type'> & { source_type: 'customer_api' }),
  receivedBody: any, apiAdmission?: IpApiAdmission) {
  if (user.status !== 'active') {
    return errorJson('账号已被禁用，无法生成', 403);
  }

  if (!receivedBody || typeof receivedBody !== 'object' || Array.isArray(receivedBody)) return errorJson('视频输入无效', 400);
  if (!apiAdmission && typeof receivedBody.idempotency_key === 'string'
    && receivedBody.idempotency_key.trim().startsWith(CUSTOMER_API_REQUEST_PREFIX)) {
    return errorJson('此请求号由客户 API 使用。', 400);
  }
  const characterRequestFingerprint = videoPricingBusinessFingerprint(receivedBody);
  try { parseVideoPromptGroupRefs(receivedBody.video_prompt_groups); }
  catch { return NextResponse.json({ error: '提示词组选择无效，未提交本次生成' }, { status: 400 }); }
  if (typeof receivedBody.idempotency_key === 'string' && receivedBody.idempotency_key) {
    const original = await prisma.videoTask.findUnique({ where: { user_id_idempotency_key: { user_id: user.id, idempotency_key: receivedBody.idempotency_key } } });
    const originalParams = parseJsonRecord(original?.params_json);
    const savedCharacterRequest = originalParams?.originalRequestFingerprint || originalParams?.characterRequestFingerprint;
    if (original && savedCharacterRequest) {
      await assertCanViewTask(user, original);
      if (savedCharacterRequest !== characterRequestFingerprint) return NextResponse.json({ error: '原请求内容不同，请查询原任务', code: 'IDEMPOTENCY_PAYLOAD_MISMATCH', existing_task_id: original.id }, { status: 409 });
      return ipDeduplicatedTaskResponse(original);
    }
    if (original?.request_fingerprint?.startsWith('pricing-v2:')
      && receivedBody.canvas_video_batch === undefined && !receivedBody.idempotency_key.startsWith('cvb:')) {
      await assertCanViewTask(user, original);
      if (original.request_fingerprint !== videoPricingBusinessFingerprint(receivedBody)) return NextResponse.json({ error: '原请求内容不同，请查询原任务', code: 'IDEMPOTENCY_PAYLOAD_MISMATCH', existing_task_id: original.id }, { status: 409 });
      return NextResponse.json(canvasVideoBatchTaskResponse(original));
    }
  }
  const volcengineSettings = apiAdmission?.providerSettings || await getVolcengineIpApiSettings();
  if (!isVolcengineIpApiReady(volcengineSettings)) return errorJson('请先在 API 整合页配置并启用火山 IP 生成 API', 500);
  if (hasCodexApiAuthSignal(request) && receivedBody.reference_image_inputs !== undefined) {
    try { receivedBody = await prepareCodexVideoCreation(user, { ...receivedBody, provider: 'volcengine_ip', entry: 'ip', model: receivedBody.model || volcengineSettings.default_model }); }
    catch (error) { if (error instanceof CreationError || error instanceof AuthError) return NextResponse.json({ error: error.message, code: error instanceof CreationError ? error.code : 'character_input_invalid' }, { status: error.status }); throw error; }
  }
  let restoredBatch: Awaited<ReturnType<typeof restoreCanvasVideoBatchCreate>>;
  try { restoredBatch = await restoreCanvasVideoBatchCreate(user, receivedBody, 'ip'); }
  catch (error) {
    if (error instanceof CanvasVideoBatchError) return NextResponse.json({ error: error.message, code: error.code, ...error.details }, { status: error.status });
    throw error;
  }
  if (restoredBatch.existingTask) return NextResponse.json(canvasVideoBatchTaskResponse(restoredBatch.existingTask));
  const body = restoredBatch.body as typeof receivedBody;
  let groupRefs: ReturnType<typeof parseVideoPromptGroupRefs>;
  let videoGroups: Awaited<ReturnType<typeof resolveVideoPromptGroups>>;
  try {
    groupRefs = assertVideoPromptGroupSurface({ ...body, entry: 'ip', provider: 'volcengine_ip' });
    if (groupRefs.length && hasCodexApiAuthSignal(request)) throw new VideoPromptGroupError('提示词组仅供本人在视频生成页选用，原输入保留', 403);
    videoGroups = await resolveVideoPromptGroups(user, groupRefs, typeof body.prompt === 'string' ? body.prompt : '');
    if (groupRefs.length) { body.provider = 'volcengine_ip'; body.entry = 'ip'; }
  } catch (error) {
    if (error instanceof VideoPromptGroupError || isPrivatePromptError(error)) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    throw error;
  }
  let canvasInputs: Awaited<ReturnType<typeof resolveCanvasReferenceInputs>> = null;
  const originalCanvasRequest = body.idempotency_key ? await prisma.videoTask.findUnique({ where: { user_id_idempotency_key: { user_id: user.id, idempotency_key: body.idempotency_key } }, select: { id: true } }) : null;
  if (!originalCanvasRequest) {
    try { canvasInputs = await resolveCanvasReferenceInputs(user, { ...body, provider: 'volcengine_ip', model: body.model || volcengineSettings.default_model }, prisma, { target: 'video' }); Object.assign(body, applyCanvasReferenceInputs(body, canvasInputs)); }
    catch (error) { if (error instanceof AuthError) return errorJson(error.message, error.status); throw error; }
  }
  let characterReferences: Awaited<ReturnType<typeof resolveVideoCharacterReferences>>;
  let imageInputs: ReturnType<typeof videoReferenceImageInputs>;
  try {
    const characterBody = { ...body, provider: 'volcengine_ip', entry: 'ip', model: body.model || volcengineSettings.default_model };
    imageInputs = videoReferenceImageInputs(characterBody);
    characterReferences = await resolveVideoCharacterReferences(user, characterBody);
    if (imageInputs !== undefined) {
      if (body.creation_contract_version !== 2) throw new AuthError('角色资产请使用当前创作流程，原输入已保留', 426);
      body.provider = 'volcengine_ip';
      body.entry = 'ip';
      body.reference_image_inputs = imageInputs;
      body.character_asset_references = characterReferences;
    }
  } catch (error) { if (error instanceof AuthError) return errorJson(error.message, error.status); throw error; }
  const creationBody = structuredClone(body);
  let creationV2 = false;
  try { creationV2 = isCreationV2(body); if (creationV2) await assertVideoCreationReady(); }
  catch (error) { if (error instanceof CreationError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status }); throw error; }
  const canvasAdmission: CanvasVideoAdmission | null = restoredBatch.admission;
  let response: NextResponse;
  try { response = await runCanvasAdmission(); }
  catch (error) {
    if (error instanceof AuthError) return errorJson(error.message, error.status);
    if (error instanceof VideoPromptGroupError || isPrivatePromptError(error)) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    if (error instanceof CreationError) return NextResponse.json({ error: error.message, code: error.code, field: error.field, action: error.action }, { status: error.status });
    if (!(error instanceof CanvasVideoBatchError)) throw error;
    response = NextResponse.json({ error: error.message, code: error.code, ...error.details }, { status: error.status });
  }
  if (canvasAdmission && response.status >= 400) {
    await recordCanvasVideoBatchRejection(user, canvasAdmission, response.status, await response.clone().json().catch(() => null));
  }
  return response;

  async function runCanvasAdmission() {
  try { await resolveImageInputUrls(user, body); }
  catch (error) { if (error instanceof AuthError) return errorJson(error.message, error.status); throw error; }
  if (body.model !== undefined && body.model !== null && typeof body.model !== 'string') {
    return errorJson('IP model 无效', 400);
  }
  const requestedModel = typeof body.model === 'string' && body.model.trim()
    ? body.model.trim()
    : null;
  if (requestedModel && requestedModel.length > 160) return errorJson('IP model 无效', 400);
  const selectedModel = requestedModel || volcengineSettings.default_model;
  if (!selectedModel || (!isVolcengineIpModelId(selectedModel) && selectedModel !== volcengineSettings.default_model)) {
    return errorJson('model 必须是已注册的火山 IP 模型；仅省略 model 时兼容使用 API 管理页的默认模型', 400);
  }
  const referenceMediaCapabilities = seedanceReferenceMediaCapabilities(selectedModel);
  const unsupportedTaskModeMessage = hasUnsupportedIpTaskMode(body);
  if (unsupportedTaskModeMessage) return errorJson(unsupportedTaskModeMessage, 400);
  if (body.output_format !== undefined && body.output_format !== 'mp4') {
    return errorJson('火山 IP 视频输出格式仅支持 mp4，请移除或修正 output_format 参数。', 400);
  }

  // --- Validation ---
  if (typeof body.prompt !== 'string' || !groupRefs.length && !body.prompt.trim()) {
    return errorJson('提示词不能为空', 400);
  }
  if (exceedsGenerationPromptLimit(body.prompt)) {
    return errorJson(GENERATION_PROMPT_LIMIT_MESSAGE, 400);
  }

  const generationMode: GenerationMode = body.generation_mode || 'all_in_one_reference';
  if (!VALID_GENERATION_MODES.includes(generationMode)) {
    return errorJson(`generation_mode 必须是 ${VALID_GENERATION_MODES.join(', ')}`, 400);
  }

  const requestedRatio = body.ratio || '16:9';
  const duration: VideoDuration = body.duration ?? 5;
  const resolution: VideoResolution = body.resolution || '720p';
  const ratioFollowsFirstFrame = selectedModel === SEEDANCE_2_5_IP_MODEL_ID
    && seedanceRatioFollowsFirstFrame(selectedModel, generationMode);
  const providerRatio = ratioFollowsFirstFrame ? 'adaptive' : requestedRatio;
  const resolutionApprovalConfirmed = body.resolution_approval_confirmed === true || body.resolutionApprovalConfirmed === true;
  const requestedTemplateId = typeof body.template_id === 'string' && body.template_id.trim() ? body.template_id.trim() : null;
  const requestedAgentRunId = typeof body.agent_run_id === 'string' && body.agent_run_id.trim() ? body.agent_run_id.trim() : null;
  const selectedAgentPlanKey = typeof body.selected_agent_plan_key === 'string' && body.selected_agent_plan_key.trim()
    ? body.selected_agent_plan_key.trim().slice(0, 16)
    : null;
  const agentPromptSnapshot = typeof body.agent_prompt_snapshot === 'string' && body.agent_prompt_snapshot.trim()
    ? body.agent_prompt_snapshot.trim()
    : null;
  let finalPromptSnapshot = typeof body.final_prompt_snapshot === 'string' && body.final_prompt_snapshot.trim()
    ? body.final_prompt_snapshot.trim()
    : body.prompt.trim();
  if (exceedsGenerationPromptLimit(agentPromptSnapshot)) {
    return errorJson(generationPromptLimitMessage('方案提示词'), 400);
  }
  if (exceedsGenerationPromptLimit(finalPromptSnapshot)) {
    return errorJson(generationPromptLimitMessage('最终提示词'), 400);
  }
  const promptUserEdited = body.prompt_user_edited === true;

  if (!VALID_RATIOS.includes(requestedRatio)) return errorJson('ratio 无效', 400);
  if (!Number.isInteger(duration) || duration < 4 || duration > seedanceVideoMaxDuration(selectedModel)) {
    return errorJson(`当前 IP 模型生成时长必须是 4-${seedanceVideoMaxDuration(selectedModel)} 秒的整数`, 400);
  }
  if (!VALID_RESOLUTIONS.includes(resolution) || !volcengineIpModelResolutions(selectedModel).includes(resolution)) {
    return errorJson(`当前 IP 模型不支持 ${resolution} 分辨率`, 400);
  }

  const paidGenerationGuard = evaluatePaidGenerationGuard({ request, body, requestSource });
  if (!paidGenerationGuard.allowed) {
    return NextResponse.json(paidGenerationGuardError(paidGenerationGuard), { status: 403 });
  }

  const requestedProjectId = typeof body.project_id === 'string' && body.project_id.trim()
    ? body.project_id.trim()
    : null;
  const requestedVideoCardId = typeof body.video_card_id === 'string' && body.video_card_id.trim()
    ? body.video_card_id.trim()
    : typeof body.videoCardId === 'string' && body.videoCardId.trim()
      ? body.videoCardId.trim()
      : null;
  const requestedResolutionApprovalId = typeof body.resolution_approval_id === 'string' && body.resolution_approval_id.trim()
    ? body.resolution_approval_id.trim()
    : typeof body.resolutionApprovalId === 'string' && body.resolutionApprovalId.trim()
      ? body.resolutionApprovalId.trim()
      : null;
  const requestedVideoBranchId = typeof body.video_branch_id === 'string' && body.video_branch_id.trim()
    ? body.video_branch_id.trim()
    : typeof body.videoBranchId === 'string' && body.videoBranchId.trim()
      ? body.videoBranchId.trim()
      : null;

  if (!requestedVideoCardId && !creationV2) {
    return errorJson('必须先选择视频卡，生成任务才能写入项目成本闭环', 400);
  }

  const requestedVideoCard = requestedVideoCardId ? await prisma.videoCard.findUnique({
    where: { id: requestedVideoCardId },
    select: { id: true, project_id: true },
  }) : null;
  if (requestedVideoCardId && !requestedVideoCard) {
    return errorJson('视频卡不存在', 404);
  }
  if (requestedVideoCard && requestedProjectId && requestedProjectId !== requestedVideoCard.project_id) {
    return errorJson('视频卡不属于当前项目', 400);
  }

  let project;
  let videoCard: NonNullable<Awaited<ReturnType<typeof assertCanGenerateInVideoCard>>['videoCard']> | null = null;
  try {
    const projectId = requestedVideoCard?.project_id || requestedProjectId;
    if (!projectId) throw new AuthError('请选择保存到的项目', 400);
    project = await getProjectForGeneration(user, projectId);
    if (requestedVideoCard) videoCard = (await assertCanGenerateInVideoCard(user, project.id, requestedVideoCard.id)).videoCard;
    const canvasDocumentIds = new Set([
      body.canvas_document_id,
      cleanSourceMetadata(body.source_metadata).canvas_document_id,
      requestSource.source_metadata?.canvas_document_id,
    ].filter((value): value is string => typeof value === 'string' && Boolean(value.trim())).map(value => value.trim()));
    if (canvasDocumentIds.size > 1) throw new AuthError('画布归属信息不一致', 400);
    if (body.roleMediaContext !== undefined) {
      roleMediaFingerprint(body.roleMediaContext);
      const context = body.roleMediaContext;
      if (hasCodexApiAuthSignal(request) || context.ownerId !== user.id || context.kind !== 'video'
        || canvasDocumentIds.size !== 1 || !canvasDocumentIds.has(context.documentId)
        || context.generationNodeId !== (cleanSourceMetadata(body.source_metadata).canvas_node_id || body.canvas_node_id)
        || body.client_name !== 'ultimate_canvas') throw new AuthError('角色视频必须由本人在原画布生成器确认', 403);
    }
    for (const canvasDocumentId of Array.from(canvasDocumentIds)) {
      const document = await assertCanEditCanvasDocument(user, canvasDocumentId, project.id);
      const nodeId = cleanSourceMetadata(body.source_metadata).canvas_node_id || body.canvas_node_id;
      const node = JSON.parse(document.document_json).canvas.nodes.find((item: { id: string }) => item.id === nodeId);
      if (node?.data?.roleMediaOrigin && body.roleMediaContext === undefined) throw new AuthError('此视频节点属于固定角色工作，请从原岗位重新打开生成器', 409);
    }
    for (const canvasDocumentId of Array.from(canvasDocumentIds)) await assertCanvasPromptCompatibility(user, canvasDocumentId,
      cleanSourceMetadata(body.source_metadata).canvas_node_id || body.canvas_node_id || null, body.prompt, body.promptMentions);
    if (body.promptMentions != null) {
      if (canvasDocumentIds.size !== 1 || body.client_name !== 'ultimate_canvas') throw new AuthError('图片绑定仅用于合法画布请求', 400);
      try { compileCanvasPromptReferences({ prompt: body.prompt, promptMentions: body.promptMentions, referenceImageIds: body.reference_image_ids ?? [] }); } catch (error) {
        if (error instanceof CanvasPromptReferenceError) throw new AuthError(error.message, 400); throw error;
      }
    }
  } catch (error) {
    if (error instanceof AuthError) return errorJson(error.message, error.status);
    throw error;
  }

  const videoCardId = videoCard?.id || null;
  if (!videoCardId && requestedVideoBranchId) return errorJson('没有原视频卡时不能指定方向', 400);

  let generationTemplate: { id: string; status: string } | null = null;
  if (requestedTemplateId) {
    generationTemplate = await prisma.generationTemplate.findFirst({
      where: {
        id: requestedTemplateId,
        OR: user.role === 'admin' ? [{ status: { in: ['draft', 'active'] } }] : [{ status: 'active' }],
      },
      select: { id: true, status: true },
    });
    if (!generationTemplate) return errorJson('模板不存在或不可用', 404);
  }

  let agentRun: { id: string; template_id: string; user_id: string; video_card_id: string | null } | null = null;
  if (requestedAgentRunId) {
    agentRun = await prisma.agentRun.findUnique({
      where: { id: requestedAgentRunId },
      select: { id: true, template_id: true, user_id: true, video_card_id: true },
    });
    if (!agentRun) return errorJson('Agent 执行链路不存在', 404);
    if (agentRun.user_id !== user.id && user.role !== 'admin') return errorJson('Agent 执行链路不属于当前用户', 403);
    if (generationTemplate && agentRun.template_id !== generationTemplate.id) return errorJson('Agent 执行链路与当前模板不一致', 400);
    if (agentRun.video_card_id && agentRun.video_card_id !== videoCardId) return errorJson('Agent 执行链路与当前视频卡不一致', 400);
    if (!generationTemplate) {
      generationTemplate = { id: agentRun.template_id, status: 'active' };
    }
  }

  if (!creationV2 && project.type !== 'personal' && resolution === '1080p') {
    if (!videoCard) return errorJson('原高清创作需要视频卡', 403);
    if (!resolutionApprovalConfirmed) {
      return errorJson('1080p 生成需要先确认审批通过', 403);
    }
    const baselineTaskId = videoCard.final_task_id || videoCard.current_best_task_id;
    const candidateCount = await prisma.videoTask.count({
      where: {
        video_card_id: videoCardId,
        version_role: { in: ['candidate', 'current_best', 'final'] },
      },
    });
    if (!baselineTaskId && candidateCount === 0) {
      return errorJson('1080p 必须基于候选、当前最佳或最终版任务，不能在无基准版本的视频卡上直接生成', 403);
    }
    const approval = requestedResolutionApprovalId
      ? await prisma.approvalRecord.findFirst({
          where: {
            id: requestedResolutionApprovalId,
            type: 'resolution_1080p',
            status: 'approved',
            project_id: project.id,
            video_card_id: videoCardId,
          },
        })
      : await prisma.$transaction((tx) => findUsableApproval(tx, {
          type: 'resolution_1080p',
          projectId: project.id,
          videoCardId: videoCardId,
        }));
    if (!approval) {
      const rejectedApproval = await prisma.approvalRecord.findFirst({
        where: {
          type: 'resolution_1080p',
          status: 'rejected',
          project_id: project.id,
          video_card_id: videoCardId,
        },
        orderBy: [{ rejected_at: 'desc' }, { created_at: 'desc' }],
        select: { decision_reason: true, reason: true },
      });
      if (rejectedApproval) {
        const reason = rejectedApproval.decision_reason || rejectedApproval.reason || '未填写原因';
        return errorJson(`1080p 审批已拒绝：${reason}`, 403);
      }
      return errorJson('未找到有效的 1080p 审批记录，请先在审批中心申请并通过审批', 403);
    }
    if (approval.video_card_id !== videoCardId) {
      return errorJson('1080p 审批必须绑定当前视频卡，不能跨视频卡或使用项目级通配审批', 403);
    }
    if (approval.usage_limit !== null && approval.used_count >= approval.usage_limit) {
      return errorJson('1080p 审批额度已用尽，请重新申请', 403);
    }
    if (approval.expires_at && approval.expires_at <= new Date()) {
      return errorJson('1080p 审批已过期，请重新申请', 403);
    }
    if (!approval.task_id) {
      return errorJson('1080p 审批缺少基准任务，请重新申请', 403);
    }
    const approvalBaseTask = await prisma.videoTask.findUnique({
      where: { id: approval.task_id },
      select: { id: true, video_card_id: true, version_role: true },
    });
    if (
      !approvalBaseTask
      || approvalBaseTask.video_card_id !== videoCardId
      || !['candidate', 'current_best', 'final'].includes(approvalBaseTask.version_role)
    ) {
      return errorJson('1080p 审批基准任务不属于当前视频卡候选/当前最佳/最终版', 403);
    }
  }

  if (videoCard?.ratio_locked && videoCard.ratio && !ratioFollowsFirstFrame && requestedRatio !== videoCard.ratio) {
    return errorJson(`此视频卡已锁定比例 ${videoCard.ratio}，变更比例需要先通过比例变更审批`, 403);
  }

  let videoBranch: { id: string; title: string; status: string; is_primary: boolean } | null = null;
  if (requestedVideoBranchId) {
    const branch = await prisma.videoBranch.findUnique({
      where: { id: requestedVideoBranchId },
      select: { id: true, video_card_id: true, title: true, status: true, is_primary: true },
    });
    if (!branch || branch.video_card_id !== videoCardId) {
      return errorJson('方向分支不属于当前视频卡', 400);
    }
    if (!isActiveBranchStatus(branch.status)) {
      return errorJson('方向分支已关闭、合并或升格，不能继续生成', 403);
    }
    videoBranch = branch;
  }

  // --- Pricing ---
  const billingScope = shouldBillProjectBudget(project) ? 'project' : 'user';
  const billingAccountId = billingScope === 'project' ? project.id : user.id;

  // --- Idempotency ---
  const idempotencyKey = typeof body.idempotency_key === 'string' && body.idempotency_key.trim()
    ? body.idempotency_key.trim()
    : undefined;
  if (body.idempotency_key !== undefined && (!idempotencyKey || idempotencyKey.length > 200)) {
    return errorJson('idempotency_key 无效', 400);
  }
  if (body.roleMediaContext !== undefined && !idempotencyKey) return errorJson('角色媒体必须保留原请求编号，未生成', 400);

  // --- Workspace + Reference Image Preparation ---
  const tabId = apiAdmission ? 'customer-api' : canvasInputs?.scope.workspace_key || request.headers.get('x-tab-id') || 'default';
  const bodySourceRequestId = typeof body.source_request_id === 'string' && body.source_request_id.trim()
    ? body.source_request_id.trim()
    : typeof body.codex_request_id === 'string' && body.codex_request_id.trim()
      ? body.codex_request_id.trim()
      : null;
  const sourceRequestId = requestSource.source_request_id || bodySourceRequestId || idempotencyKey || null;
  const cleanedSourceMetadata = cleanSourceMetadata(body.source_metadata);
  const clientName = cleanClientName(body.client_name);
  const isUltimateCanvasRequest = clientName === 'ultimate_canvas'
    || cleanedSourceMetadata.source === 'ultimate_canvas';
  const effectiveSourceLabel = isUltimateCanvasRequest ? '无限画布' : requestSource.source_label;
  const sourceMetadata: Record<string, unknown> = {
    ...requestSource.source_metadata,
    ...cleanedSourceMetadata,
    ...(isUltimateCanvasRequest ? { source: 'ultimate_canvas' } : {}),
    tab_id: tabId,
    idempotency_key: idempotencyKey || null,
    body_source_request_id: bodySourceRequestId,
    client_name: clientName,
    source_label: effectiveSourceLabel,
    requested_model: requestedModel,
    selected_model: selectedModel,
    admin_default_model: volcengineSettings.default_model,
    requested_parameters: {
      model: requestedModel,
      generation_mode: generationMode,
      ratio: requestedRatio,
      duration,
      resolution,
      seed: body.seed ?? -1,
      generate_audio: body.generate_audio ?? true,
      return_last_frame: body.return_last_frame ?? false,
      watermark: body.watermark ?? false,
    },
    effective_parameters: {
      model: selectedModel,
      generation_mode: generationMode,
      ratio: providerRatio,
      duration,
      resolution,
      seed: body.seed ?? -1,
      generate_audio: body.generate_audio ?? true,
      return_last_frame: body.return_last_frame ?? false,
      watermark: body.watermark ?? false,
    },
    paid_generation_guard: paidGenerationGuard.metadata,
  };
  const { id: workspaceId } = await getOrCreateWorkspace(tabId, user.id);

  let requestedReferenceImageIds = uniquePreserveOrder(
    Array.isArray(body.reference_image_ids)
      ? body.reference_image_ids
      : Array.isArray(body.referenceImageIds)
        ? body.referenceImageIds
        : [],
  );

  if (imageInputs !== undefined) requestedReferenceImageIds = imageInputs.filter(item => item.kind === 'site_image').map(item => item.referenceImageId);

  let requestedReferenceImageUrls = uniquePreserveOrder(
    Array.isArray(body.reference_image_urls)
      ? body.reference_image_urls
      : Array.isArray(body.referenceImageUrls)
        ? body.referenceImageUrls
        : [],
  );
  const referenceVideoUrls = normalizeReferenceMediaUrlList(body.reference_video_urls);
  const referenceAudioUrls = normalizeReferenceMediaUrlList(body.reference_audio_urls);
  const requestedFrameImageUrls = normalizeReferenceMediaUrlList(body.frame_image_urls);

  if (!canvasInputs && requestedReferenceImageIds.length > 0 && requestedReferenceImageUrls.length > 0) {
    return errorJson('参考图编号与参考图链接请只使用一种列表，避免其中一组素材被忽略。', 400);
  }

  if (requestedReferenceImageIds.length + requestedReferenceImageUrls.length > referenceMediaCapabilities.imageLimit) {
    return NextResponse.json({ error: `单次生成最多选择 ${referenceMediaCapabilities.imageLimit} 张参考图` }, { status: 400 });
  }

  const implicitWorkspaceImages = !apiAdmission && imageInputs === undefined && !canvasInputs && requestedReferenceImageIds.length === 0 && requestedReferenceImageUrls.length === 0
    ? await prisma.workspaceAsset.findMany({
        where: { workspace_id: workspaceId, asset: { type: 'image' } },
        orderBy: { sort_order: 'asc' },
        select: { asset_id: true, reference_image_id: true },
      })
    : [];
  const fingerprintPayload = {
    ...(creationBody.video_feishu === undefined ? {} : { video_feishu: creationBody.video_feishu }),
    ...(body.canvas_references === undefined ? {} : { canvas_references: body.canvas_references }),
    prompt: body.prompt.trim(),
    ...(groupRefs.length ? { videoPromptGroups: { refs: groupRefs, fingerprint: videoGroups.fingerprint } } : {}),
    ...(body.promptMentions != null ? { canvasPromptMentions: parseCanvasPromptMentions(body.promptMentions) } : {}),
    provider: VOLCENGINE_IP_VIDEO_PROVIDER,
    requestedModel,
    model: selectedModel,
    generationMode,
    requestedRatio,
    providerRatio,
    duration,
    resolution,
    seed: body.seed ?? -1,
    generateAudio: body.generate_audio ?? true,
    returnLastFrame: body.return_last_frame ?? false,
    watermark: body.watermark ?? false,
    priceCeiling: body.max_estimated_cost ?? null,
    ...(typeof body.pricing_revision === 'string' ? { pricingRevision: body.pricing_revision } : {}),
    projectId: project.id,
    videoCardId: videoCardId,
    videoBranchId: requestedVideoBranchId,
    ...(imageInputs === undefined ? {} : { reference_image_inputs: imageInputs, characterAssetReferences: characterReferences }),
    referenceImageIds: requestedReferenceImageIds,
    referenceImageUrls: requestedReferenceImageUrls,
    implicitWorkspaceImages: implicitWorkspaceImages.map((item) => ({
      assetId: item.asset_id,
    })),
    referenceVideoUrls: referenceVideoUrls,
    referenceAudioUrls: referenceAudioUrls,
    frameImageUrls: requestedFrameImageUrls,
    firstFrameUrl: typeof body.first_frame_url === 'string' ? body.first_frame_url.trim() : null,
    lastFrameUrl: typeof body.last_frame_url === 'string' ? body.last_frame_url.trim() : null,
    omniReferenceTaskType: body.omni_reference_task_type ?? null,
    outputFormat: body.output_format ?? null,
    templateId: requestedTemplateId,
    agentRunId: requestedAgentRunId,
    selectedAgentPlanKey,
    agentPromptSnapshot,
    finalPromptSnapshot,
    promptUserEdited,
    resolutionApprovalId: requestedResolutionApprovalId,
    resolutionApprovalConfirmed,
    workspaceId,
    sourceType: requestSource.source_type,
    ...(body.roleMediaContext === undefined ? {} : { roleMediaContext: roleMediaFingerprint(body.roleMediaContext) }),
  };
  const requestFingerprint = apiAdmission?.fingerprint || generationRequestFingerprint(fingerprintPayload);
  sourceMetadata.request_fingerprint = requestFingerprint;
  if (characterReferences?.length) sourceMetadata.private_character_assets = true;
  if (groupRefs.length) sourceMetadata.video_prompt_groups = { schema: 1, refs: groupRefs };
  if (idempotencyKey) {
    const existing = await prisma.videoTask.findUnique({
      where: { user_id_idempotency_key: { user_id: user.id, idempotency_key: idempotencyKey } },
    });
    if (existing) await assertCanvasVideoBatchDedupe(user, canvasAdmission, existing);
    if (existing) {
      const decision = ipIdempotencyDecision(existing, requestFingerprint, videoCardId);
      if (decision !== 'deduplicated') return ipIdempotencyConflict(existing, decision);
      return ipDeduplicatedTaskResponse(existing);
    }
  }
  let priceQuote: VideoPricingQuote;
  try {
    priceQuote = apiAdmission?.priceQuote || await quoteVideoPricing({ provider: 'volcengine_ip', model: selectedModel, resolution, duration });
    if (!apiAdmission) requireVideoPricingRevision(priceQuote, body.pricing_revision);
  } catch (error) {
    const failure = videoPricingError(error);
    return NextResponse.json({ error: failure?.message || '报价暂不可用，原参数和素材已保留', code: failure?.code || 'pricing_unavailable' }, { status: failure?.status || 503 });
  }
  const pricing = priceQuote.pricing, estimatedCost = pricing.estimatedCost;
  const costCeilingError = validateRequestCostCeiling(body.max_estimated_cost, estimatedCost);
  if (costCeilingError) return errorJson(costCeilingError, 400);

  if (requestSource.source_type === 'codex_api' && requestedReferenceImageUrls.length > 0) {
    try {
      const importedReferences = await importReferenceImageUrlsToSite({
        user,
        workspaceId,
        projectId: project.id,
        sourceRequestId,
        sourceLabel: effectiveSourceLabel,
        urls: requestedReferenceImageUrls,
        maxImages: referenceMediaCapabilities.imageLimit,
      });
      requestedReferenceImageIds = uniquePreserveOrder([
        ...requestedReferenceImageIds,
        ...importedReferences.map((item) => item.referenceImageId),
      ]);
      requestedReferenceImageUrls = [];
      sourceMetadata.imported_reference_images = importedReferences.map((item) => ({
        asset_id: item.assetId,
        reference_image_id: item.referenceImageId,
        original_url: item.originalUrl,
      }));
    } catch (error) {
      if (error instanceof ReferenceImportError) {
        return NextResponse.json(
          { error: error.code, message: error.message },
          { status: error.status },
        );
      }
      throw error;
    }
  }

  const workspaceReferenceBackfill = apiAdmission || canvasInputs ? [] : await ensureWorkspaceImageAssetsHaveReferenceImages({
    user,
    workspaceId,
    projectId: project.id,
    sourceRequestId,
    sourceLabel: effectiveSourceLabel,
    metadataSource: requestSource.source_type === 'codex_api' ? 'codex_api_workspace' : 'web_workspace',
  });
  if (workspaceReferenceBackfill.length > 0) {
    sourceMetadata.workspace_reference_backfill = workspaceReferenceBackfill.map((item) => ({
      asset_id: item.assetId,
      reference_image_id: item.referenceImageId,
    }));
  }

  let workspaceReferenceImageIds = uniquePreserveOrder(
    (await prisma.workspaceAsset.findMany({
      where: {
        workspace_id: workspaceId,
        reference_image_id: { not: null },
      },
      orderBy: { sort_order: 'asc' },
      select: { reference_image_id: true },
    })).map((item) => item.reference_image_id || ''),
  );

  if (requestedReferenceImageIds.length > 0) {
    const workspaceIdSet = new Set(workspaceReferenceImageIds);
    let missingFromWorkspace = requestedReferenceImageIds.filter((id) => !workspaceIdSet.has(id));
    if (missingFromWorkspace.length > 0 && isUltimateCanvasRequest) {
      const importedToWorkspace: Array<{
        asset_id: string;
        reference_image_id: string;
        workspace_asset_id: string;
      }> = [];

      for (const referenceImageId of missingFromWorkspace) {
        const image = await assertCanUseReferenceImage(user, referenceImageId);
        if (!image.asset_id) continue;
        const workspaceAssetId = await addAssetToWorkspace(
          workspaceId,
          image.asset_id,
          'reference_image',
          user.id,
          { referenceImageId: image.id, allowSharedAsset: true },
        );
        importedToWorkspace.push({
          asset_id: image.asset_id,
          reference_image_id: image.id,
          workspace_asset_id: workspaceAssetId,
        });
        workspaceIdSet.add(image.id);
      }

      if (importedToWorkspace.length > 0) {
        sourceMetadata.canvas_reference_workspace_import = importedToWorkspace;
        workspaceReferenceImageIds = uniquePreserveOrder([
          ...workspaceReferenceImageIds,
          ...importedToWorkspace.map((item) => item.reference_image_id),
        ]);
        missingFromWorkspace = requestedReferenceImageIds.filter((id) => !workspaceIdSet.has(id));
      }
    }

    if (missingFromWorkspace.length > 0) {
      return NextResponse.json(
        { error: 'REFERENCE_IMAGE_NOT_IN_WORKSPACE', message: '参考图必须先加入当前生成工作台' },
        { status: 400 },
      );
    }
  }

  if (requestedReferenceImageIds.length === 0 && requestedReferenceImageUrls.length > referenceMediaCapabilities.imageLimit) {
    return NextResponse.json({ error: `单次生成最多选择 ${referenceMediaCapabilities.imageLimit} 张参考图` }, { status: 400 });
  }

  const generationReferenceImageIds = requestedReferenceImageIds.length > 0
    ? requestedReferenceImageIds
    : imageInputs !== undefined ? [] : requestedReferenceImageUrls.length > 0
      ? []
      : apiAdmission || body.canvas_references !== undefined ? [] : workspaceReferenceImageIds;
  if (imageInputs === undefined && !(body.promptMentions != null && new RegExp('@图[0-9]+(?![\\p{N}A-Za-z_])', 'u').test(body.prompt)) && /图\d+/.test(body.prompt) && generationReferenceImageIds.length > 0
    && (generationReferenceImageIds.length !== workspaceReferenceImageIds.length
      || generationReferenceImageIds.some((id, index) => id !== workspaceReferenceImageIds[index]))) {
    return errorJson('提示词引用了工作台图号，但本次图片列表或顺序与工作台不同。请先在工作台整理素材后再提交，避免图号错位。', 400);
  }
  if (generationReferenceImageIds.length > referenceMediaCapabilities.imageLimit) {
    return NextResponse.json({ error: `单次生成最多选择 ${referenceMediaCapabilities.imageLimit} 张参考图` }, { status: 400 });
  }
  let generationReferenceImages: Awaited<ReturnType<typeof getAuthorizedReferenceImagesForUse>> = [];
  try {
    generationReferenceImages = generationReferenceImageIds.length > 0
      ? await getAuthorizedReferenceImagesForUse(user, generationReferenceImageIds, referenceMediaCapabilities.imageLimit)
      : [];
  } catch (error) {
    if (error instanceof AuthError) return errorJson(error.message, error.status);
    throw error;
  }
  const generationReferenceAlbumIds = uniquePreserveOrder(generationReferenceImages.map((image) => image.album_id));

  let preparedImages: PreparedRefImage[];
  let prepareErrors: string[];
  let prepSummary: { total: number; publicUrl: number; r2Uploaded: number; skipped: number; hasLocalPath: boolean };
  try {
    if (apiAdmission) {
      preparedImages = apiAdmission.preparedImages;
      prepareErrors = [];
      prepSummary = { total: preparedImages.length, publicUrl: preparedImages.length, r2Uploaded: 0, skipped: 0, hasLocalPath: false };
    } else {
    ({ preparedImages, prepareErrors, summary: prepSummary } = await prepareReferenceImages(
      workspaceId,
      canvasInputs ? [] : generationReferenceImageIds,
      canvasInputs ? canvasInputs.orderedImageUrls : requestedReferenceImageUrls,
      user.id,
      Boolean(canvasInputs) || imageInputs !== undefined,
      generationReferenceImages,
    ));
    }
  } catch (error) {
    console.error('[IpTasksCreate] Reference image preparation failed:', error);
    return NextResponse.json(
      {
        error: 'REFERENCE_IMAGE_PREP_FAILED',
        message: `参考图处理失败：${error instanceof Error ? error.message : '服务临时异常'}`,
      },
      { status: 400 },
    );
  }

  if (prepSummary.skipped > 0) {
    const referenceImageFailure = buildReferenceImagePreparationFailure(prepareErrors);
    return NextResponse.json(
      { error: referenceImageFailure.error, message: referenceImageFailure.message, details: { errors: prepareErrors } },
      { status: 400 },
    );
  }

  // --- Build mode-specific reference arrays ---
  let referenceImageUrls: string[] = [];
  let firstFrameUrl: string | undefined = body.first_frame_url;
  let lastFrameUrl: string | undefined = body.last_frame_url;
  let frameImageUrls: string[] = requestedFrameImageUrls;

  switch (generationMode) {
    case 'all_in_one_reference':
      if (firstFrameUrl || lastFrameUrl || frameImageUrls.length > 0) {
        return errorJson('全能参考模式请使用参考图列表，不要同时传入首尾帧或多帧参数。', 400);
      }
      referenceImageUrls = imageInputs === undefined ? preparedImages.map((img) => img.originalUrl)
        : orderedVideoImageUrls(imageInputs, preparedImages.map(img => img.originalUrl), characterReferences || []);
      break;
    case 'first_last_frame': {
      if (!firstFrameUrl) firstFrameUrl = preparedImages[0]?.originalUrl;
      if (!lastFrameUrl) lastFrameUrl = preparedImages[1]?.originalUrl;
      if (!firstFrameUrl) return errorJson('首尾帧模式必须提供首帧图片', 400);
      if (frameImageUrls.length > 0) {
        return errorJson('首尾帧模式不接受额外的多帧图片；请改用智能多帧模式后再提交。', 400);
      }
      const unusedPreparedImages = preparedImages.filter((image) => (
        image.originalUrl !== firstFrameUrl && image.originalUrl !== lastFrameUrl
      ));
      if (unusedPreparedImages.length > 0) {
        return errorJson(
          `首尾帧模式只会提交首帧和尾帧；当前还有 ${unusedPreparedImages.length} 张参考图未对应到帧位。请改用全能参考或智能多帧，避免素材被忽略。`,
          400,
        );
      }
      if (videoCard?.ratio_locked && videoCard.ratio && ratioFollowsFirstFrame) {
        let firstFrameDimensions = preparedImages.find((image) => image.originalUrl === firstFrameUrl) || null;
        if (!firstFrameDimensions) {
          const firstFrameAsset = await prisma.asset.findFirst({
            where: { original_url: firstFrameUrl, type: 'image' },
            select: { width: true, height: true },
          });
          if (firstFrameAsset?.width && firstFrameAsset.height) {
            firstFrameDimensions = {
              name: '首帧',
              originalUrl: firstFrameUrl,
              sourceType: 'external',
              order: 0,
              width: firstFrameAsset.width,
              height: firstFrameAsset.height,
            };
          }
        }
        if (!firstFrameDimensions?.width || !firstFrameDimensions.height) {
          return errorJson(
            `此视频卡已锁定比例 ${videoCard.ratio}。Seedance 2.5 首尾帧比例跟随首帧，但目前无法确认首帧尺寸；请先将首帧素材加入工作台后再提交。`,
            403,
          );
        }
        if (!imageMatchesRatio(firstFrameDimensions.width, firstFrameDimensions.height, videoCard.ratio)) {
          return errorJson(
            `此视频卡已锁定比例 ${videoCard.ratio}，但首帧尺寸 ${firstFrameDimensions.width}x${firstFrameDimensions.height} 的比例不匹配。请更换首帧或先通过比例变更审批。`,
            403,
          );
        }
      }
      break;
    }
    case 'smart_multi_frame':
      if (firstFrameUrl || lastFrameUrl) return errorJson('智能多帧模式请使用多帧列表，不要同时传入首尾帧参数。', 400);
      if (frameImageUrls.length === 0) frameImageUrls = preparedImages.map((img) => img.originalUrl);
      if (preparedImages.some((image) => !frameImageUrls.includes(image.originalUrl))) {
        return errorJson('当前有参考图未包含在多帧列表中，请统一素材列表后再提交，避免遗漏图片。', 400);
      }
      if (frameImageUrls.length < 2) return errorJson('智能多帧模式至少需要 2 张图片', 400);
      break;
  }

  if (generationMode !== 'all_in_one_reference' && (referenceVideoUrls.length > 0 || referenceAudioUrls.length > 0)) {
    return errorJson('首尾帧和智能多帧模式不支持参考视频或音频，请切换到全能参考模式。', 400);
  }

  const nonPublicReferenceMediaUrl = firstNonPublicReferenceMediaUrl([
    ...referenceVideoUrls,
    ...referenceAudioUrls,
  ]);
  if (nonPublicReferenceMediaUrl) {
    return errorJson('参考视频/音频必须是公网可访问 URL，请重新上传素材或配置 R2/TOS 存储。', 400);
  }
  const hasVisualReference = referenceImageUrls.length > 0
    || Boolean(firstFrameUrl)
    || Boolean(lastFrameUrl)
    || frameImageUrls.length > 0
    || referenceVideoUrls.length > 0;
  if (!referenceMediaCapabilities.audioOnly && referenceAudioUrls.length > 0 && !hasVisualReference) {
    return errorJson('音频参考不能单独使用，至少还需要 1 个图片或视频参考素材。', 400);
  }

  const finalReferenceImageUrls = uniquePreserveOrder([
    ...referenceImageUrls,
    ...(firstFrameUrl ? [firstFrameUrl] : []),
    ...(lastFrameUrl ? [lastFrameUrl] : []),
    ...frameImageUrls,
  ]);
  if (finalReferenceImageUrls.length > referenceMediaCapabilities.imageLimit) {
    return errorJson(`当前 IP 模型单次生成最多支持 ${referenceMediaCapabilities.imageLimit} 张参考图。`, 400);
  }
  if (referenceVideoUrls.length > referenceMediaCapabilities.videoLimit
    || referenceAudioUrls.length > referenceMediaCapabilities.audioLimit) {
    return errorJson(`当前 IP 模型最多支持 ${referenceMediaCapabilities.videoLimit} 个参考视频和 ${referenceMediaCapabilities.audioLimit} 个参考音频。`, 400);
  }

  let authorizedVideos: AuthorizedLocalReferenceVideo[];
  try { authorizedVideos = await authorizeLocalReferenceVideos(user, referenceVideoUrls); }
  catch { return errorJson('参考视频当前不可用或没有使用权限，尚未提交。', 403); }

  let preflightVideos = seedanceMediaItemsFromUrls('video', referenceVideoUrls);
  let preflightAudios = seedanceMediaItemsFromUrls('audio', referenceAudioUrls);
  if (selectedModel === SEEDANCE_2_5_IP_MODEL_ID) {
    try {
      [preflightVideos, preflightAudios] = await Promise.all([
        probeIpReferenceMedia(referenceVideoUrls, 'video', authorizedVideos),
        probeIpReferenceMedia(referenceAudioUrls, 'audio'),
      ]);
    } catch (error) {
      return NextResponse.json({
        error: 'REFERENCE_MEDIA_METADATA_UNAVAILABLE',
        message: error instanceof Error
          ? error.message
          : '无法核对参考视频或音频的真实信息，请重新上传后再试。尚未扣点。',
      }, { status: 400 });
    }
  }

  const referenceMediaPreflightIssue = validateSeedanceReferenceMediaPreflight({
    model: selectedModel,
    images: seedanceImageItemsFromUrls(preparedImages, finalReferenceImageUrls),
    videos: preflightVideos,
    audios: preflightAudios,
  });
  if (referenceMediaPreflightIssue) {
    return NextResponse.json(
      {
        error: referenceMediaPreflightIssue.code,
        message: referenceMediaPreflightIssue.message,
      },
      { status: 400 },
    );
  }

  // --- Prompt validation + rendering ---
  const hasCanvasBindings = body.promptMentions != null && new RegExp('@图[0-9]+(?![\\p{N}A-Za-z_])', 'u').test(body.prompt);
  if (imageInputs !== undefined) validateOrderedImagePrompt(body.prompt, imageInputs.length);
  const promptValidation = apiAdmission || imageInputs !== undefined || hasCanvasBindings ? { valid: true, missing: [] } : await validatePromptReferences(body.prompt, workspaceId);
  if (!promptValidation.valid) {
    return NextResponse.json(
      { error: 'PROMPT_REFERENCE_ERROR', message: `prompt 中引用的图号不存在: ${promptValidation.missing.join(', ')}` },
      { status: 400 },
    );
  }
  let promptRendered: string, assetMapping: Record<string, string>;
  try {
    const rendered = apiAdmission ? { promptRendered: body.prompt.trim(), assetMapping: {} }
      : imageInputs !== undefined
      ? { promptRendered: body.prompt, assetMapping: Object.fromEntries(referenceImageUrls.map((url, index) => [`图片${index + 1}`, url])) }
      : hasCanvasBindings
      ? await compileCanvasVideoPrompt(user, body.prompt, body.promptMentions, generationReferenceImageIds, preparedImages, finalReferenceImageUrls)
      : await renderPromptWithAssets(body.prompt, workspaceId, generationMode);
    ({ promptRendered, assetMapping } = rendered);
    if (groupRefs.length) {
      const compiled = await resolveVideoPromptGroups(user, groupRefs, promptRendered);
      promptRendered = compiled.prompt; finalPromptSnapshot = promptRendered;
    }
    if ('canvasPromptFingerprint' in rendered) sourceMetadata.canvas_prompt_fingerprint = rendered.canvasPromptFingerprint;
  } catch (error) { if (error instanceof AuthError) return errorJson(error.message, error.status); throw error; }

  // --- Build provider input ---
  const seed = body.seed ?? -1;
  const generateAudio = body.generate_audio ?? true;
  const returnLastFrame = body.return_last_frame ?? false;
  const watermark = body.watermark ?? false;

  const providerInput: CreateVideoInput = {
    prompt: promptRendered,
    generation_mode: generationMode,
    ratio: providerRatio as CreateVideoInput['ratio'],
    duration: duration as CreateVideoInput['duration'],
    resolution: resolution as CreateVideoInput['resolution'],
    seed,
    generate_audio: generateAudio,
    return_last_frame: returnLastFrame,
    watermark,
    reference_image_urls: referenceImageUrls,
    reference_video_urls: referenceVideoUrls,
    reference_audio_urls: referenceAudioUrls,
    first_frame_url: firstFrameUrl,
    last_frame_url: lastFrameUrl,
    frame_image_urls: frameImageUrls,
    callback_url: body.callback_url,
    execution_expires_after: body.execution_expires_after,
  };

  let referenceVideoDelivery: ReferenceVideoDelivery | undefined;
  try { referenceVideoDelivery = await planReferenceVideoDelivery(user, providerInput, 'ip', authorizedVideos); }
  catch (error) { return error instanceof RangeError ? errorJson(error.message, 400)
      : errorJson('参考视频安全交付暂不可用，尚未提交，请联系管理员。', 409); }

  // --- Create snapshot ---
  if (groupRefs.length) await assertPrivateVolcengineIpDestination(selectedModel, videoGroups.origins);
  const providerPayload = buildVolcengineIpCreatePayload({
    ...providerInput,
    model: selectedModel,
  });
  let ipReferenceTransport: Partial<CreateVideoInput> = {};
  const canPullSignedImageUrls = referenceImageSignedUrlsSupported(VOLCENGINE_IP_VIDEO_PROVIDER, volcengineSettings.base_url);
  try {
    const authorizedTransportImages: AuthorizedImage[] = [...generationReferenceImages];
    for (const image of preparedImages) {
      if (!image.providerAssetId || !image.sourceOriginalUrl
        || !isAuthorizedReferenceOriginal(generationReferenceImages, image.sourceOriginalUrl)) continue;
      const asset = await prisma.asset.findFirst({
        where: { id: image.providerAssetId, owner_id: user.id, type: 'image', status: 'active', original_url: image.originalUrl },
        select: { original_url: true, type: true, status: true, mime_type: true, file_size: true },
      });
      if (!asset) throw Error('本次参考图派生已变化，原图保留，尚未提交视频生成');
      authorizedTransportImages.push({ url: image.originalUrl, asset });
    }
    ipReferenceTransport = await volcengineIpLocalReferenceTransport({ ...providerInput, model: selectedModel }, authorizedTransportImages, undefined, canPullSignedImageUrls);
  } catch (error) { return errorJson(error instanceof Error ? error.message : '参考图传输准备失败，尚未提交视频生成', 400); }
  const content = providerPayload.content;
  const snapshot = await createTaskSnapshot({
    workspaceId,
    generationMode,
    promptRaw: body.prompt,
    input: providerInput,
    ...(imageInputs === undefined ? {} : { promptRenderedOverride: promptRendered, assetMappingOverride: {} }),
    providerPayloadJson: JSON.stringify({
      ...providerPayload,
      requested_parameters: sourceMetadata.requested_parameters,
      effective_parameters: sourceMetadata.effective_parameters,
      reference_count: imageInputs?.length ?? preparedImages.length,
      ...(imageInputs === undefined ? {} : { reference_image_inputs: imageInputs, character_asset_references: characterReferences }),
    }),
    ...(groupRefs.length ? { promptRenderedOverride: promptRendered, assetMappingOverride: imageInputs === undefined ? assetMapping : {}, protectedGroups: { origins: videoGroups.origins } } : {}),
    contentOverride: content,
  });
  const taskParams = {
    ...(groupRefs.length ? { videoPromptGroups: groupRefs, videoPromptGroupsContract: 1, videoPromptGroupFingerprint: videoGroups.fingerprint, originalRequestFingerprint: characterRequestFingerprint } : {}),
    ...(imageInputs === undefined ? {} : { reference_image_inputs: imageInputs, characterAssetReferences: characterReferences, characterRequestFingerprint }),
    ...(creationBody.video_feishu === undefined ? {} : { video_feishu: creationBody.video_feishu }),
    ...(canvasInputs ? { canvas_references: canvasInputs.references } : {}),
    requestedModel,
    model: selectedModel,
    requestedParameters: sourceMetadata.requested_parameters,
    effectiveParameters: sourceMetadata.effective_parameters,
    request_fingerprint: requestFingerprint,
    max_estimated_cost: body.max_estimated_cost ?? null,
    ratio: requestedRatio, duration, resolution, seed,
    generateAudio, returnLastFrame, watermark, resolutionApprovalConfirmed,
    referenceAlbumIds: generationReferenceAlbumIds,
    referenceImageIds: generationReferenceImageIds,
    videoCardId: videoCardId,
    videoBranchId: videoBranch?.id || null,
    templateId: generationTemplate?.id || null,
    agentRunId: agentRun?.id || null,
    selectedAgentPlanKey,
    promptUserEdited,
    preparedImages: preparedImages.map((img) => ({
      name: img.name,
      originalUrl: img.originalUrl,
      sourceType: img.sourceType,
      providerSafeResize: img.providerSafeResize,
    })),
    prepSummary,
    source: {
      type: requestSource.source_type,
      label: effectiveSourceLabel,
      requestId: sourceRequestId,
      paidGenerationGuard: paidGenerationGuard.metadata,
    },
  };

  // --- Credit check + freeze + create single VideoTask in ONE transaction ---
  let taskId: string;
  let createdTask!: {
    id: string;
    user_id: string | null;
    owner_user_id: string | null;
    project_id: string | null;
    video_card_id: string | null;
    provider: string;
    provider_task_id: string | null;
    model: string;
    resolution: string | null;
    duration: number | null;
    estimated_cost: number | null;
    pricing_rule_id: string | null;
    pricing_snapshot: string | null;
    billing_scope: string;
    billing_account_id: string | null;
  };
  try {
    const result = await prisma.$transaction(async (tx) => {
      if (apiAdmission) await apiAdmission.beforeCreate(tx);
      await resolveCanvasReferenceInputs(user, { ...body, provider: 'volcengine_ip', model: selectedModel }, tx, { target: 'video' });
      await resolveVideoCharacterReferences(user, { ...body, provider: 'volcengine_ip', entry: 'ip', model: selectedModel }, tx);
      await assertMultiviewRequestFence(tx, user.id, idempotencyKey);
      await assertProjectActiveInTransaction(tx, user, project.id);
      await assertLegacyCreationSourceLocks(tx, user, creationBody, project.id);
      await assertCanvasVideoAdmission(tx, user, body, canvasAdmission, { projectId: project.id,
        videoCardId: videoCardId, branchId: videoBranch?.id || null, amount: estimatedCost });
      if (!apiAdmission) await assertVideoPricingAcceptance(priceQuote, body.pricing_revision, tx);
      const taskData = {
          provider: VOLCENGINE_IP_VIDEO_PROVIDER,
          model: selectedModel,
          generation_mode: generationMode,
          prompt: body.prompt.trim(),
          source_type: requestSource.source_type,
          source_label: effectiveSourceLabel,
          source_request_id: sourceRequestId,
          source_metadata_json: JSON.stringify(sourceMetadata),
          ratio: requestedRatio,
          duration,
          resolution,
          seed,
          generate_audio: generateAudio,
          return_last_frame: returnLastFrame,
          watermark,
          reference_image_urls: referenceImageUrls.length > 0 ? JSON.stringify(referenceImageUrls) : null,
          reference_album_ids: generationReferenceAlbumIds.length > 0 ? JSON.stringify(generationReferenceAlbumIds) : null,
          reference_image_ids: generationReferenceImageIds.length > 0 ? JSON.stringify(generationReferenceImageIds) : null,
          reference_video_urls: referenceVideoUrls.length > 0 ? JSON.stringify(referenceVideoUrls) : null,
          reference_audio_urls: referenceAudioUrls.length > 0 ? JSON.stringify(referenceAudioUrls) : null,
          first_frame_url: firstFrameUrl || null,
          last_frame_url: lastFrameUrl || null,
          frame_image_urls: frameImageUrls.length > 0 ? JSON.stringify(frameImageUrls) : null,
          local_status: 'submitted',
          user_id: user.id,
          owner_user_id: user.id,
          project_id: project.id,
          video_card_id: videoCardId,
          video_branch_id: videoBranch?.id || null,
          template_id: generationTemplate?.id || null,
          agent_run_id: agentRun?.id || null,
          selected_agent_plan_key: selectedAgentPlanKey,
          agent_prompt_snapshot: agentPromptSnapshot,
          final_prompt_snapshot: finalPromptSnapshot,
          prompt_user_edited: promptUserEdited,
          visibility: project.type === 'personal' ? 'private' : 'project',
          estimated_cost: estimatedCost,
          frozen_cost: estimatedCost,
          pricing_snapshot: JSON.stringify(pricing),
          pricing_rule_id: pricing.pricingRuleId,
          idempotency_key: idempotencyKey || null,
          billing_scope: billingScope,
          billing_account_id: billingAccountId,
          workspace_id: workspaceId,
          snapshot_id: snapshot.id,
          params_json: JSON.stringify(taskParams),
      };
      const task = await tx.videoTask.create({ data: groupRefs.length
        ? protectVideoPromptGroupTask({ ...taskData, id: randomUUID() }, videoGroups.origins) : taskData });

      if (apiAdmission) await apiAdmission.bindTask(tx, task.id);
      await linkPromptOptimization(tx, user, project.id, workspaceId, JSON.stringify(groupRefs),
        task.id, body.prompt_optimization_application_id, body.prompt);
      await enqueueVideoFeishuNotification(tx, user.id, task, creationBody.video_feishu);
      await acceptVideoCreationIntent(tx, user, creationBody, { taskId: task.id, cost: estimatedCost, pricingRevision: priceQuote.revision,
        ...(canvasAdmission ? { batchChildId: canvasAdmission.reference.child_id } : {}) });

      const usageAttribution = { sourceKind: 'video_task' as const, sourceId: task.id,
        actorUserId: user.id, ownerUserId: task.owner_user_id || task.user_id,
        billingSubjectType: task.billing_scope, billingSubjectId: task.billing_account_id,
        projectId: task.project_id, occurredAt: task.created_at, contextOrigin: 'ip-video-create' };
      if (body.roleMediaContext && typeof body.roleMediaContext === 'object' && 'runId' in body.roleMediaContext) {
        await inheritUsageAttribution(tx, { ...usageAttribution, parentSourceKind: 'role_run', parentSourceId: String(body.roleMediaContext.runId) });
      } else await recordUsageAttribution(tx, usageAttribution);

      if (!creationV2 && project.type !== 'personal' && resolution === '1080p') {
        const approval = requestedResolutionApprovalId
          ? await tx.approvalRecord.findFirst({
              where: {
                id: requestedResolutionApprovalId,
                type: 'resolution_1080p',
                status: 'approved',
                project_id: project.id,
                video_card_id: videoCardId,
              },
            })
          : await findUsableApproval(tx, {
              type: 'resolution_1080p',
              projectId: project.id,
              videoCardId: videoCardId,
            });
        if (!approval) throw new Error('未找到可用的 1080p 审批额度');
        if (approval.video_card_id !== videoCardId) throw new Error('1080p 审批必须绑定当前视频卡');
        if (!approval.task_id) throw new Error('1080p 审批缺少基准任务');
        const baseTask = await tx.videoTask.findUnique({
          where: { id: approval.task_id },
          select: { id: true, video_card_id: true, version_role: true },
        });
        if (
          !baseTask
          || baseTask.video_card_id !== videoCardId
          || !['candidate', 'current_best', 'final'].includes(baseTask.version_role)
        ) {
          throw new Error('1080p 审批基准任务不属于当前视频卡候选/当前最佳/最终版');
        }
        await consumeApprovalForTask(tx, {
          approvalId: approval.id,
          taskId: task.id,
          userId: user.id,
          metadata: {
            project_id: project.id,
            video_card_id: videoCardId,
            baseline_task_id: approval.task_id,
            resolution,
            estimated_cost: estimatedCost,
          },
        });
        await tx.videoTask.update({
          where: { id: task.id },
          data: {
            params_json: JSON.stringify({
              ...taskParams,
              resolutionApprovalId: approval.id,
              resolutionApprovalBaselineTaskId: approval.task_id,
            }),
          },
        });
      }

      let freezeSnapshot: string;
      try {
        if (billingScope === 'project') {
          const freeze = await allocateProjectTaskBudget(tx, {
            projectId: project.id,
            taskId: task.id,
            amount: estimatedCost,
            operatorId: user.id,
          });
          freezeSnapshot = freeze.snapshot;
        } else {
          const freeze = await allocateTaskCredits(tx, {
            id: user.id,
            role: apiAdmission?.context.key.customer.user.role ?? user.role,
            account_type: user.account_type,
            user_profile: user.user_profile,
            status: user.status,
          }, estimatedCost, task.id, { balanceOnly: Boolean(apiAdmission && user.account_type === 'external') });
          freezeSnapshot = freeze.snapshot;

          await tx.creditLedger.create({
            data: {
              user_id: user.id,
              type: 'task_freeze',
              amount: -estimatedCost,
              balance_before: freeze.balance_before,
              balance_after: freeze.balance_after,
              frozen_before: freeze.frozen_before,
              frozen_after: freeze.frozen_after,
              related_task_id: task.id,
              reason: `任务创建冻结 ${estimatedCost} 点`,
              metadata_json: JSON.stringify({ allocations: freeze.allocations, source_metadata: sourceMetadata }),
            },
          });
        }
      } catch (error) {
        throw new CreditError(
          error instanceof Error ? error.message : billingScope === 'project' ? '项目预算不足' : '点数不足',
          billingScope === 'project' ? 'INSUFFICIENT_PROJECT_BUDGET' : 'INSUFFICIENT_CREDITS',
        );
      }

      await tx.videoTask.update({
        where: { id: task.id },
        data: { credit_freeze_snapshot: freezeSnapshot },
      });

      if (body.roleMediaContext !== undefined) await bindRoleMediaTask(tx, { user, context: body.roleMediaContext,
        generationNodeId: String(cleanSourceMetadata(body.source_metadata).canvas_node_id || body.canvas_node_id) },
      { kind: 'video', taskId: task.id, requestId: idempotencyKey || task.id, ordinal: 1,
        model: selectedModel, providerId: VOLCENGINE_IP_VIDEO_PROVIDER, reservedPoints: estimatedCost });

      await tx.operationLog.create({
        data: {
          operator_id: user.id,
          action: requestSource.source_type === 'codex_api' ? 'generation_create_codex_api' : 'generation_create',
          target_type: 'VideoTask',
          target_id: task.id,
          detail: JSON.stringify({
            project_id: project.id,
            video_card_id: videoCardId,
            template_id: generationTemplate?.id || null,
            agent_run_id: agentRun?.id || null,
            selected_agent_plan_key: selectedAgentPlanKey,
            owner_user_id: user.id,
            estimated_cost: estimatedCost,
            billing_scope: billingScope,
            billing_account_id: billingAccountId,
            reference_album_ids: generationReferenceAlbumIds,
            reference_image_ids: generationReferenceImageIds,
            source_type: requestSource.source_type,
            source_label: effectiveSourceLabel,
            source_request_id: sourceRequestId,
            source_metadata: sourceMetadata,
            paid_generation_guard: paidGenerationGuard.metadata,
          }),
        },
      });

      await recordTaskCostEstimate(tx, task, pricing, user.id);

      if (agentRun) {
        await tx.agentRun.update({
          where: { id: agentRun.id },
          data: {
            video_task_id: task.id,
            video_card_id: videoCardId,
            status: 'submitted',
            selected_plan_key: selectedAgentPlanKey || undefined,
            final_prompt_snapshot: finalPromptSnapshot,
            user_edited: promptUserEdited,
          },
        });
        if (selectedAgentPlanKey) {
          await tx.templateMemory.create({
            data: {
              template_id: generationTemplate?.id || agentRun.template_id,
              user_id: user.id,
              agent_run_id: agentRun.id,
              video_task_id: task.id,
              memory_type: 'plan_selected',
              signal: 'positive',
              summary: `用户选择了方案 ${selectedAgentPlanKey}`,
              metadata_json: JSON.stringify({ planKey: selectedAgentPlanKey, prompt_user_edited: promptUserEdited }),
            },
          });
        }
      }

      await bindCanvasVideoBatchTask(tx, canvasAdmission, task.id, estimatedCost);
      return task;
    });

    taskId = result.id;
    createdTask = result;
  } catch (err) {
    if (err instanceof CustomerApiError) throw err;
    if (err instanceof VideoFeishuError) return NextResponse.json({ error: videoFeishuErrorText(err.code), code: `video_feishu_${err.code}` }, { status: err.status });
    if (err instanceof CanvasVideoBatchError) {
      if (canvasAdmission && err.code === 'canvas_video_batch_child_accepted') {
        const original = await restoreCanvasVideoBatchCreate(user, receivedBody, 'ip');
        if (original.existingTask) return NextResponse.json(canvasVideoBatchTaskResponse(original.existingTask));
      }
      return NextResponse.json({ error: err.message, code: err.code, ...err.details }, { status: err.status });
    }
    if (idempotencyKey && isPrismaUniqueConstraintError(err)) {
      const existing = await prisma.videoTask.findUnique({
        where: { user_id_idempotency_key: { user_id: user.id, idempotency_key: idempotencyKey } },
      });
      if (existing) {
        await assertCanvasVideoBatchDedupe(user, canvasAdmission, existing);
        const decision = ipIdempotencyDecision(existing, requestFingerprint, videoCardId);
        if (decision !== 'deduplicated') return ipIdempotencyConflict(existing, decision);
        return ipDeduplicatedTaskResponse(existing);
      }
    }
    const pricingFailure = videoPricingError(err);
    if (pricingFailure) return NextResponse.json({ error: pricingFailure.message, code: pricingFailure.code }, { status: pricingFailure.status });
    if (err instanceof AuthError) return errorJson(err.message, err.status);
    if (err instanceof CreditError) {
      if (err.code === 'INSUFFICIENT_PROJECT_BUDGET') {
        await prisma.$transaction((tx) => notifyProjectOwner(tx, {
          projectId: project.id,
          actorUserId: user.id,
          type: 'project_budget_insufficient',
          title: '项目预算不足',
          body: err.message,
          metadata: {
            attempted_cost: estimatedCost,
            video_card_id: videoCardId,
          },
        })).catch((notificationError) => {
          console.error('[TasksCreate] Failed to notify project budget shortage:', notificationError);
        });
      }
      return NextResponse.json({ error: err.code, message: err.message }, { status: 400 });
    }
    throw err;
  }

  // --- Call Volcengine Ark provider DIRECTLY (no internal HTTP) ---
  let providerRequestId: string | null = null;
  let submissionStarted = false;
  let providerTaskId: string | null = null;
  let providerResult: Awaited<ReturnType<typeof createVolcengineIpVideoTask>> | null = null;
  try {
    providerInput.clientRequestId = taskId;
    providerInput.client_request_id = taskId;
    if (apiAdmission) {
      const dispatch = await prisma.videoTask.updateMany({
        where: { id: taskId, local_status: 'submitted', provider_client_request_id: null },
        data: { provider_client_request_id: taskId },
      });
      if (!dispatch.count) throw new CustomerApiError('DISPATCH_CLOSED', '原任务已结束，未再次提交。', 409);
    } else {
      await prisma.videoTask.update({ where: { id: taskId }, data: { provider_client_request_id: taskId } });
    }

    const providerRequest = await createProviderApiRequest({
      task: createdTask,
      endpoint: 'volcengine_ip.createContentsGenerationsTask',
      method: 'POST',
      idempotencyKey: idempotencyKey || null,
      requestPayload: groupRefs.length ? { video_prompt_groups: { schema: 1, refs: groupRefs }, provider: VOLCENGINE_IP_VIDEO_PROVIDER, model: selectedModel, generation_mode: generationMode, ratio: requestedRatio, duration, resolution } : {
        ...providerPayload,
        client_request_id: taskId,
        source: {
          type: requestSource.source_type,
          label: effectiveSourceLabel,
          requestId: sourceRequestId,
          paidGenerationGuard: paidGenerationGuard.metadata,
        },
      },
    });
    providerRequestId = providerRequest.id;

    const deliveredVideoUrls = referenceVideoDelivery ? await prepareReferenceVideoDelivery(taskId, user,
      providerInput.reference_video_urls || [], referenceVideoDelivery, Date.now()) : providerInput.reference_video_urls;
    const stagedImages = await stageReferenceImageDelivery(createdTask, { ...providerInput, ...ipReferenceTransport });
    const deliveredImages = await prepareReferenceImageDelivery(createdTask, stagedImages.input, stagedImages.delivery, volcengineSettings.base_url);
    if (apiAdmission) providerInput.callback_url = apiVideoCallbackUrl(taskId);
    const submittedInput = {
      ...providerInput,
      ...deliveredImages,
      reference_video_urls: deliveredVideoUrls,
      model: selectedModel,
    };
    if (!canPullSignedImageUrls && Buffer.byteLength(JSON.stringify(buildVolcengineIpCreatePayload(submittedInput))) > 8_000_000) throw new Error('参考图请求超过8MB，尚未发送视频生成');
    submissionStarted = true;
    const acceptedProviderResult = await createVolcengineIpVideoTask(submittedInput, { privateOrigins: videoGroups.origins, ...(apiAdmission ? {
      apiKey: apiAdmission.providerSettings.api_key!, baseUrl: apiAdmission.providerSettings.base_url, model: selectedModel,
    } : {}) });
    providerResult = acceptedProviderResult;
    providerTaskId = acceptedProviderResult.provider_task_id || null;

    const acceptance = {
      provider_task_id: acceptedProviderResult.provider_task_id,
      raw_create_response: groupRefs.length || apiAdmission ? JSON.stringify({ accepted: true }) : JSON.stringify(acceptedProviderResult.raw),
      local_status: 'submitted',
    };
    if (apiAdmission) await prisma.videoTask.updateMany({
      where: { id: taskId, provider_task_id: null, local_status: 'submitted' }, data: acceptance,
    });
    else await prisma.videoTask.update({
      where: { id: taskId },
      data: acceptance,
    });

    await markProviderApiRequestAccepted({
      requestId: providerRequest.id,
      task: { ...createdTask, provider_task_id: acceptedProviderResult.provider_task_id },
      providerTaskId: acceptedProviderResult.provider_task_id,
      responseSummary: {
        provider_task_id: acceptedProviderResult.provider_task_id,
        response_keys: acceptedProviderResult.raw && typeof acceptedProviderResult.raw === 'object'
          ? Object.keys(acceptedProviderResult.raw as Record<string, unknown>)
          : [],
      },
    });

    if (agentRun) {
      await prisma.$transaction(async (tx) => {
        await tx.agentRun.update({
          where: { id: agentRun.id },
          data: {
            status: 'submitted',
            video_task_id: taskId,
            final_prompt_snapshot: finalPromptSnapshot,
            user_edited: promptUserEdited,
          },
        });
        await tx.agentRunStep.create({
          data: {
            agent_run_id: agentRun.id,
            step_key: 'volcengine_ip_submit',
            title: '火山 IP 执行',
            input_json: JSON.stringify({ task_id: taskId, template_id: generationTemplate?.id || null }),
            output_json: JSON.stringify({ provider_task_id: acceptedProviderResult.provider_task_id, status: 'submitted' }),
            sort_order: 6,
          },
        });
        await tx.templateMemory.create({
          data: {
            template_id: generationTemplate?.id || agentRun.template_id,
            user_id: user.id,
            agent_run_id: agentRun.id,
            video_task_id: taskId,
            memory_type: 'task_result',
            signal: 'neutral',
            summary: '任务已提交火山 IP 生成接口，等待生成结果回写',
            metadata_json: JSON.stringify({ provider_task_id: acceptedProviderResult.provider_task_id }),
          },
        });
      });
    }

    startTaskLocalization(taskId);
    const referenceImageResizeSummary = buildReferenceImageResizeSummary(preparedImages);

    return NextResponse.json({
      id: taskId,
      provider_task_id: acceptedProviderResult.provider_task_id,
      status: 'submitted',
      estimated_cost: estimatedCost,
      frozen_cost: estimatedCost,
      pricing: publicVideoPricing(priceQuote),
      workspace_id: workspaceId,
      project_id: project.id,
      video_card_id: videoCardId,
      template_id: generationTemplate?.id || null,
      agent_run_id: agentRun?.id || null,
      selected_agent_plan_key: selectedAgentPlanKey,
      billing_scope: billingScope,
      billing_account_id: billingAccountId,
      snapshot_id: snapshot.id,
      ...(groupRefs.length ? { video_prompt_groups: groupRefs, video_prompt_groups_contract: 1 } : { prompt_rendered: promptRendered, asset_mapping: assetMapping }),
      reference_album_ids: generationReferenceAlbumIds,
      reference_image_ids: generationReferenceImageIds,
      reference_image_notice: referenceImageResizeSummary
        ? `已自动把 ${referenceImageResizeSummary.resized_count} 张过大的参考图压缩到平台允许尺寸，原图不会被修改。`
        : null,
      reference_image_resize_summary: referenceImageResizeSummary,
      source_type: requestSource.source_type,
      source_label: effectiveSourceLabel,
      source_request_id: sourceRequestId,
      created_at: new Date().toISOString(),
    });
  } catch (err) {
    const providerErrorMessage = groupRefs.length ? '视频服务暂未完成本次生成，请核对原任务状态和费用。' : volcengineProviderErrorMessage(err);
    const providerErrorCode = groupRefs.length ? 'PROVIDER_CREATE_FAILED' : volcengineProviderErrorCode(err);
    const providerHttpStatus = isPrivatePromptError(err) ? err.status : volcengineProviderHttpStatus(err);
    const providerDiagnostic = volcengineIpSafeErrorDiagnostic(err);
    const providerDiagnosticSuffix = providerDiagnostic ? [
      providerDiagnostic.http_status ? `HTTP ${providerDiagnostic.http_status}` : '',
      providerDiagnostic.provider_code || '',
      providerDiagnostic.parameter || '',
      providerDiagnostic.request_id ? `request=${providerDiagnostic.request_id}` : '',
    ].filter(Boolean).join('; ') : '';
    const explicitProviderRejection = !providerTaskId && err instanceof VolcengineIpRequestError
      && typeof err.statusCode === 'number'
      && err.statusCode >= 400
      && err.statusCode < 500
      && ![408, 409, 425].includes(err.statusCode);

    if (submissionStarted && !explicitProviderRejection && !(isPrivatePromptError(err) && !err.deliveryAttempted)) {
      const unconfirmedMessage = providerTaskId
        ? '火山已返回任务编号，但本地记录尚未确认完成。点数冻结保留，请勿重复提交；可查询任务状态或联系管理员核对。'
        : '上游提交结果尚未确认，点数冻结保留。请勿重复提交，可用原请求号查询状态或联系管理员核对。';
      const unconfirmedParams = {
        ...taskParams,
        submission_unconfirmed: true,
        provider_request_id: providerRequestId,
        provider_task_id: providerTaskId,
      };
      if (providerRequestId) {
        if (providerTaskId) {
          await markProviderApiRequestAccepted({
            requestId: providerRequestId,
            task: { ...createdTask, provider_task_id: providerTaskId },
            providerTaskId,
            responseSummary: {
              provider_task_id: providerTaskId,
              response_keys: providerResult?.raw && typeof providerResult.raw === 'object'
                ? Object.keys(providerResult.raw as Record<string, unknown>)
                : [],
              local_recording_unconfirmed: true,
            },
          }).catch(() => {});
        } else {
          await markProviderApiRequestFailed({
            requestId: providerRequestId,
            errorCode: 'IP_SUBMISSION_UNCONFIRMED',
            errorMessage: `${unconfirmedMessage}${providerDiagnosticSuffix ? ` [${providerDiagnosticSuffix}]` : ''}`,
            httpStatus: providerDiagnostic?.http_status,
            responseSummary: {
              ...(providerDiagnostic ? { provider_diagnostic: providerDiagnostic } : {}),
              error: { code: 'IP_SUBMISSION_UNCONFIRMED', http_status: providerHttpStatus },
              reference_media: buildReferenceMediaFailureSummary({
                preparedImages,
                imageUrls: finalReferenceImageUrls,
                referenceVideoUrls,
                referenceAudioUrls,
              }),
            },
          }).catch(() => {});
        }
      }
      const unconfirmed = {
          provider_task_id: providerTaskId,
          ...(providerResult && !apiAdmission ? { raw_create_response: JSON.stringify(providerResult.raw) } : {}),
          local_status: 'submitted',
          error_code: 'IP_SUBMISSION_UNCONFIRMED',
          error_message: unconfirmedMessage,
          params_json: JSON.stringify(unconfirmedParams),
      };
      try {
        if (apiAdmission) await prisma.videoTask.updateMany({
          where: { id: taskId, provider_task_id: null, local_status: 'submitted' }, data: unconfirmed,
        });
        else await prisma.videoTask.update({ where: { id: taskId }, data: unconfirmed });
      } catch (recordError) {
        console.error('[IpTasksCreate] Failed to persist unconfirmed submission state:', recordError);
      }
      if (providerTaskId) startTaskLocalization(taskId);
      return NextResponse.json({
        error: 'IP_SUBMISSION_UNCONFIRMED',
        error_code: 'IP_SUBMISSION_UNCONFIRMED',
        submission_unconfirmed: true,
        message: unconfirmedMessage,
        id: taskId,
        task_id: taskId,
        idempotency_key: idempotencyKey || null,
        provider_task_id: providerTaskId,
        status: 'submitted',
      }, { status: 202 });
    }

    const userFacingProviderMessage = isProviderReferenceImageSizeError(providerErrorMessage)
      ? `${providerReferenceImageSizeMessage(providerErrorMessage)} 已返还冻结点数。`
      : `${providerErrorMessage}，已返还冻结点数`;
    if (providerRequestId) {
      await markProviderApiRequestFailed({
        requestId: providerRequestId,
        errorCode: providerErrorCode,
        errorMessage: `${providerErrorMessage}${providerDiagnosticSuffix ? ` [${providerDiagnosticSuffix}]` : ''}`,
        httpStatus: providerDiagnostic?.http_status,
        responseSummary: {
          ...(providerDiagnostic ? { provider_diagnostic: providerDiagnostic } : {}),
          error: {
            code: providerErrorCode,
            user_message: userFacingProviderMessage,
            http_status: providerHttpStatus,
          },
          reference_media: buildReferenceMediaFailureSummary({
            preparedImages,
            imageUrls: finalReferenceImageUrls,
            referenceVideoUrls,
            referenceAudioUrls,
          }),
        },
      }).catch(() => {});
    }
    await handleProviderFailure(
      taskId,
      user.id,
      estimatedCost,
      providerErrorMessage,
    );
    if (agentRun) {
      await prisma.$transaction(async (tx) => {
        await tx.agentRun.update({
          where: { id: agentRun.id },
          data: {
            status: 'failed',
            error_message: providerErrorMessage,
            completed_at: new Date(),
          },
        });
        await tx.agentRunStep.create({
          data: {
            agent_run_id: agentRun.id,
            step_key: 'volcengine_ip_failed',
            title: '火山 IP 执行失败',
            input_json: JSON.stringify({ task_id: taskId }),
            output_json: JSON.stringify({ error: providerErrorMessage }),
            sort_order: 6,
          },
        });
        await tx.templateMemory.create({
          data: {
            template_id: generationTemplate?.id || agentRun.template_id,
            user_id: user.id,
            agent_run_id: agentRun.id,
            video_task_id: taskId,
            memory_type: 'task_result',
            signal: 'negative',
            summary: '火山 IP 提交失败，已返还冻结点数',
            metadata_json: JSON.stringify({ error: providerErrorMessage }),
          },
        });
      }).catch(() => {});
    }
    return NextResponse.json(
      {
        error: 'PROVIDER_CREATE_FAILED',
        message: userFacingProviderMessage,
        task_id: taskId,
      },
      { status: providerHttpStatus },
    );
  }
}

  }
// --- Failure handler: release frozen credits in a single transaction ---
async function handleProviderFailure(
  taskId: string,
  userId: string,
  frozenAmount: number,
  errorMessage: string,
) {
  await prisma.$transaction(async (tx) => {
    const existingSettlement = await tx.creditLedger.findFirst({
      where: {
        related_task_id: taskId,
        type: { in: ['task_success_deduct', 'task_failed_refund'] },
      },
    });
    if (existingSettlement) return;

    const taskBeforeSettlement = await tx.videoTask.findUnique({ where: { id: taskId } });
    if (!taskBeforeSettlement) return;

    const consumedApprovals = await tx.approvalUsage.findMany({
      where: { task_id: taskId, creation_intent_id: null },
      select: { approval_id: true },
    });
    if (consumedApprovals.length > 0) {
      await tx.approvalUsage.deleteMany({ where: { task_id: taskId, creation_intent_id: null } });
      for (const usage of consumedApprovals) {
        await tx.approvalRecord.updateMany({
          where: { id: usage.approval_id, used_count: { gt: 0 } },
          data: { used_count: { decrement: 1 } },
        });
      }
    }

    await tx.videoTask.update({
      where: { id: taskId },
      data: {
        local_status: 'failed',
        error_message: errorMessage,
        error_code: 'PROVIDER_CREATE_FAILED',
        completed_at: new Date(),
      },
    });

    if (taskBeforeSettlement.billing_scope === 'project' && taskBeforeSettlement.project_id) {
      const settlement = await settleProjectTaskBudget(tx, {
        projectId: taskBeforeSettlement.project_id,
        taskId,
        terminalStatus: 'failed',
        frozenAmount,
        freezeSnapshot: taskBeforeSettlement.credit_freeze_snapshot,
        operatorId: userId,
      });

      const failedTask = await tx.videoTask.update({
        where: { id: taskId },
        data: {
          frozen_cost: 0,
          actual_cost: 0,
          refund_amount: settlement.refundedAmount,
        },
      });

      await recordTaskCostSettlement(tx, failedTask, 'failed', userId);
      return;
    }

    const settlement = await settleTaskCredits(tx, {
      taskId,
      userId,
      terminalStatus: 'failed',
      frozenAmount,
      freezeSnapshot: taskBeforeSettlement.credit_freeze_snapshot,
    });

    const failedTask = await tx.videoTask.update({
      where: { id: taskId },
      data: {
        frozen_cost: 0,
        actual_cost: 0,
        refund_amount: settlement.refundedAmount,
      },
    });

    await tx.creditLedger.create({
      data: {
        user_id: userId,
        type: 'task_failed_refund',
        amount: settlement.refundedAmount,
        balance_before: settlement.balanceBefore,
        balance_after: settlement.balanceAfter,
        frozen_before: settlement.frozenBefore,
        frozen_after: settlement.frozenAfter,
        related_task_id: taskId,
        reason: `任务创建失败，返还冻结 ${settlement.refundedAmount} 点`,
        metadata_json: JSON.stringify({
          allocations: settlement.allocations,
          expired_closed: settlement.expiredClosedAmount,
          source_metadata: parseJsonRecord(taskBeforeSettlement.source_metadata_json),
        }),
      },
    });

    await recordTaskCostSettlement(tx, failedTask, 'failed', userId);
  });
}

// --- Reference image preparation (extracted from /api/video/create) ---
interface PreparedRefImage {
  name: string;
  originalUrl: string;
  sourceOriginalUrl?: string;
  providerAssetId?: string;
  sourceType: 'upload' | 'gallery' | 'external';
  order: number;
  width?: number | null;
  height?: number | null;
  providerSafeResize?: {
    originalWidth?: number;
    originalHeight?: number;
    outputWidth?: number;
    outputHeight?: number;
    originalPixels?: number;
    maxPixels?: number;
  };
}

function isAuthorizedReferenceOriginal(images: AuthorizedImage[], url: string) {
  const local = siteUploadPathFromUrl(url);
  return images.some(image => image.asset?.type === 'image' && image.asset.status === 'active'
    && (image.asset.original_url === url || Boolean(local && siteUploadPathFromUrl(image.asset.original_url) === local)));
}

function buildReferenceImageResizeSummary(preparedImages: PreparedRefImage[]) {
  const resizedItems = preparedImages.filter((image) => image.providerSafeResize);
  if (resizedItems.length === 0) return null;
  return {
    resized_count: resizedItems.length,
    max_pixels: PROVIDER_REFERENCE_IMAGE_MAX_PIXELS,
    items: resizedItems.map((image) => ({
      name: image.name,
      original_width: image.providerSafeResize?.originalWidth ?? null,
      original_height: image.providerSafeResize?.originalHeight ?? null,
      output_width: image.providerSafeResize?.outputWidth ?? null,
      output_height: image.providerSafeResize?.outputHeight ?? null,
      original_pixels: image.providerSafeResize?.originalPixels ?? null,
      max_pixels: image.providerSafeResize?.maxPixels ?? PROVIDER_REFERENCE_IMAGE_MAX_PIXELS,
    })),
  };
}

function buildReferenceImagePreparationFailure(prepareErrors: string[]) {
  const joinedErrors = prepareErrors.join('；');
  if (isProviderReferenceImageSizeError(joinedErrors)) {
    return {
      error: 'REFERENCE_IMAGE_TOO_LARGE',
      message: '参考图尺寸过大，系统已尝试自动压缩到合规尺寸，但这张图处理失败。请换一张更小的图，或先压缩后再提交。',
    };
  }
  return {
    error: 'REFERENCE_IMAGE_NOT_PUBLIC',
    message: '参考图无法生成公网 URL，请换一张可访问的图片后重试。',
  };
}

async function prepareReferenceImages(
  workspaceId: string,
  preferredReferenceImageIds: string[] = [],
  preferredReferenceImageUrls: string[] = [],
  ownerId: string,
  forceEmptyWorkspaceReferences = false,
  authorizedImages: AuthorizedImage[] = [],
): Promise<{
  preparedImages: PreparedRefImage[];
  prepareErrors: string[];
  summary: { total: number; publicUrl: number; r2Uploaded: number; skipped: number; hasLocalPath: boolean };
}> {
  const selectedIds = uniquePreserveOrder(preferredReferenceImageIds);
  const selectedReferenceImageUrls = uniquePreserveOrder(preferredReferenceImageUrls);
  const prepareErrors: string[] = [];
  let skipped = 0;

  let imageItems: Array<{
    asset: {
      id: string;
      file_name: string | null;
      original_url: string;
      type: string;
      width: number | null;
      height: number | null;
      mime_type: string | null;
    } | null;
    originalUrl: string;
  }> = [];

  const workspaceReferenceAssets = await prisma.workspaceAsset.findMany({
    where: { workspace_id: workspaceId },
    include: { asset: true },
    orderBy: { sort_order: 'asc' },
  });

  if (selectedIds.length > 0) {
    const workspaceMap = new Map<string, NonNullable<typeof workspaceReferenceAssets[number]['asset']>>();
    for (const wa of workspaceReferenceAssets) {
      if (wa.reference_image_id) {
        workspaceMap.set(wa.reference_image_id, wa.asset);
      }
    }

    for (const referenceImageId of selectedIds) {
      const asset = workspaceMap.get(referenceImageId);
      if (!asset) {
        prepareErrors.push(`[${referenceImageId}] 参考图未在当前生成工作台内`);
        skipped += 1;
        continue;
      }

      if (asset.type !== 'image') {
        prepareErrors.push(`[${referenceImageId}] 参考图素材不是图片`);
        skipped += 1;
        continue;
      }

      imageItems.push({ asset, originalUrl: asset.original_url });
    }
  } else if (selectedReferenceImageUrls.length > 0) {
    const matchedAssets = await prisma.asset.findMany({
      where: { original_url: { in: selectedReferenceImageUrls } },
    });
    const matchedByUrl = new Map(matchedAssets.map((asset) => [asset.original_url, asset]));

    for (const rawUrl of selectedReferenceImageUrls) {
      const asset = matchedByUrl.get(rawUrl) ?? null;
      if (asset && asset.type !== 'image') {
        prepareErrors.push(`[${rawUrl}] 参考图素材不是图片`);
        skipped += 1;
        continue;
      }
      imageItems.push({ asset: asset ? {
        id: asset.id,
        file_name: asset.file_name,
        original_url: asset.original_url,
        type: asset.type,
        width: asset.width,
        height: asset.height,
        mime_type: asset.mime_type,
      } : null, originalUrl: rawUrl });
    }
  } else if (!forceEmptyWorkspaceReferences) {
    imageItems = workspaceReferenceAssets
      .filter((item) => item.asset.type === 'image')
      .map((item) => ({ asset: {
        id: item.asset.id,
        file_name: item.asset.file_name,
        original_url: item.asset.original_url,
        type: item.asset.type,
        width: item.asset.width,
        height: item.asset.height,
        mime_type: item.asset.mime_type,
      }, originalUrl: item.asset.original_url }));
  }

  const preparedImages: PreparedRefImage[] = [];
  let publicUrl = 0;
  let r2Uploaded = 0;
  let hasLocalPath = false;

  for (let i = 0; i < imageItems.length; i++) {
    const item = imageItems[i];
    const originalUrl = item.originalUrl;
    const isPublicUrl = originalUrl.startsWith('https://') && !isLocalhostHost(originalUrl);
    const isR2 = originalUrl.includes('.r2.') || originalUrl.includes('r2.dev') || originalUrl.includes('.toscdn.');
    const isLocalPath = originalUrl.startsWith('/');

    if (isPublicUrl) {
      let providerUrl = originalUrl;
      let sourceType: PreparedRefImage['sourceType'] = isR2 ? 'upload' : 'external';
      let providerSafeResize: PreparedRefImage['providerSafeResize'];
      let providerAssetId: string | undefined;
      let safeWidth = item.asset?.width ?? null;
      let safeHeight = item.asset?.height ?? null;
      if (item.asset) {
        const shouldResize = Boolean(getProviderSafeImageResizeDimensions(item.asset.width, item.asset.height));
        try {
          const safeReference = await ensureProviderSafeReferenceImageUrl({ originalUrl, asset: item.asset, ownerId,
            ...(siteUploadPathFromUrl(originalUrl) && isAuthorizedReferenceOriginal(authorizedImages, originalUrl)
              ? { readOriginal: () => readAuthorizedLocalReferenceOriginal(originalUrl, authorizedImages) } : {}) });
          providerUrl = safeReference.providerUrl;
          safeWidth = safeReference.outputWidth ?? safeReference.width ?? safeWidth;
          safeHeight = safeReference.outputHeight ?? safeReference.height ?? safeHeight;
          if (safeReference.resized) {
            providerAssetId = safeReference.providerAssetId;
            r2Uploaded += 1;
            sourceType = 'upload';
            providerSafeResize = {
              originalWidth: safeReference.width,
              originalHeight: safeReference.height,
              outputWidth: safeReference.outputWidth,
              outputHeight: safeReference.outputHeight,
              originalPixels: safeReference.originalPixels,
              maxPixels: safeReference.maxPixels,
            };
          }
        } catch (error) {
          skipped += 1;
          const rawMessage = error instanceof Error ? error.message : String(error);
          const message = shouldResize || isProviderReferenceImageSizeError(rawMessage)
            ? providerReferenceImageSizeMessage(rawMessage)
            : `参考图处理失败: ${rawMessage}`;
          prepareErrors.push(`[${i + 1}] ${message}`);
          continue;
        }
      }
      publicUrl += 1;
      preparedImages.push({
        name: item.asset?.file_name || `图${i + 1}`,
        originalUrl: providerUrl,
        sourceOriginalUrl: originalUrl,
        providerAssetId,
        sourceType,
        order: i,
        width: safeWidth,
        height: safeHeight,
        providerSafeResize,
      });
      continue;
    }

    if (isLocalPath) {
      hasLocalPath = true;
      const localFilePath = path.join(process.cwd(), 'public', originalUrl.replace(/^\/+/, ''));
      if (!fs.existsSync(localFilePath)) {
        skipped += 1;
        prepareErrors.push(`[${i + 1}] 本地文件不存在: ${originalUrl}`);
        continue;
      }

      let providerUrl: string | null = null;
      try {
        if (item.asset?.id) {
          const result = await ensureSiteAssetPublicUrl(item.asset.id);
          providerUrl = result.asset.original_url;
        } else {
          providerUrl = sameOriginPublicUrlForLocalUpload(originalUrl);
          if (!providerUrl) throw new Error(`本地素材没有可用公网地址: ${originalUrl}`);
        }
      } catch (err) {
        skipped += 1;
        prepareErrors.push(`[${i + 1}] 本地素材公网链接准备失败: ${err instanceof Error ? err.message : String(err)}`);
        continue;
      }

      r2Uploaded += 1;
      preparedImages.push({
        name: item.asset?.file_name || `图${i + 1}`,
        originalUrl: providerUrl,
        sourceType: 'upload',
        order: i,
        width: item.asset?.width ?? null,
        height: item.asset?.height ?? null,
      });
      continue;
    }

    skipped += 1;
    prepareErrors.push(`[${i + 1}] 非公网 URL: ${originalUrl}`);
  }

  return {
    preparedImages,
    prepareErrors,
    summary: {
      total: selectedIds.length > 0
        ? selectedIds.length
        : selectedReferenceImageUrls.length > 0
          ? selectedReferenceImageUrls.length
          : imageItems.length,
      publicUrl,
      r2Uploaded,
      skipped,
      hasLocalPath,
    },
  };
}

function isLocalhostHost(url: string): boolean {
  try {
    const u = new URL(url);
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname.startsWith('192.168.') || u.hostname.startsWith('10.') || u.hostname.startsWith('172.');
  } catch { return false; }
}

class CreditError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}
