import { videoRoute } from '@/lib/integrations/seedance-route';
import { getPricingModelAvailability } from '@/lib/pricing/policy';
import { pricingModelAvailable } from '@/lib/pricing/model-availability-contract';
import { NextResponse } from 'next/server';
import { getProviderConfig, isApiKeyConfigured } from '@/lib/provider/jimeng';
import { getAiMediaKitApiSettings, safeAiMediaKitConfigDto } from '@/lib/integrations/aimediakit';
import { getH3ApiSettings, safeH3ConfigDto } from '@/lib/integrations/h3';
import { seedanceDraftCapability } from '@/lib/provider/seedance-draft';
import { isSeedanceVideoExtensionEnabled } from '@/lib/provider/seedance-video-extension';
import { seedanceVideoDurationCapabilities } from '@/lib/provider/seedance-models';
import { volcengineIpCapabilities } from '@/lib/integrations/volcengine-ip-models';
import { getVolcengineIpApiSettings, isVolcengineIpApiReady } from '@/lib/integrations/volcengine-ip';

export const dynamic = 'force-dynamic';

export async function GET() {
  const config = getProviderConfig();
  const availability = await getPricingModelAvailability();
  const modelOptions = config.model_options.filter(model => pricingModelAvailable(availability, 'video', model.id, {}, 'seedance'));
  const aiMediaKitConfig = safeAiMediaKitConfigDto(await getAiMediaKitApiSettings());
  const h3Config = safeH3ConfigDto(await getH3ApiSettings());
  const ipStatus = await getVolcengineIpApiSettings().then(settings => ({ enabled: settings.enabled, ready: isVolcengineIpApiReady(settings), status: 'known' as const }))
    .catch(() => ({ enabled: null, ready: null, status: 'unknown' as const }));

  return NextResponse.json({
    ordinary_route: await videoRoute(),
    provider: 'seedance',
    base_url: config.baseUrl,
    model: modelOptions.some(model => model.id === config.model) ? config.model : '',
    model_options: modelOptions,
    duration_by_model: Object.fromEntries(Object.entries(seedanceVideoDurationCapabilities()).filter(([model]) => pricingModelAvailable(availability, 'video', model))),
    ip_video: { provider: 'volcengine_ark', models: volcengineIpCapabilities().filter(model => pricingModelAvailable(availability, 'video', model.id, {}, 'volcengine_ark')), draft: false, edit: false, extend: false, ...ipStatus },
    api_key_configured: isApiKeyConfigured(),
    seedance_draft: seedanceDraftCapability(),
    seedance_video_extension_enabled: isSeedanceVideoExtensionEnabled(),
    aimediakit_enhance_video: {
      enabled: aiMediaKitConfig.enabled && pricingModelAvailable(availability, 'enhance', 'enhance-video'),
      ready: aiMediaKitConfig.ready && pricingModelAvailable(availability, 'enhance', 'enhance-video'),
      base_url: aiMediaKitConfig.base_url,
      api_key_configured: aiMediaKitConfig.api_key_configured,
    },
    h3_video: {
      provider: h3Config.provider,
      enabled: h3Config.enabled && h3Config.preset_options.some(model => pricingModelAvailable(availability, 'h3', model.id)),
      ready: h3Config.ready && h3Config.preset_options.some(model => pricingModelAvailable(availability, 'h3', model.id)),
      configured: h3Config.configured,
      base_url_configured: Boolean(h3Config.base_url),
      default_preset_id: h3Config.default_preset_id,
      default_lora_id: h3Config.default_lora_id,
      preset_options: h3Config.preset_options.filter(model => pricingModelAvailable(availability, 'h3', model.id)),
      lora_options: h3Config.lora_options,
      api_token_configured: h3Config.api_token_configured,
      admin_queue_ready: h3Config.admin_queue_ready,
      health: h3Config.health
        ? {
            api: h3Config.health.api,
            version: h3Config.health.version,
            worker: h3Config.health.worker,
            comfyui: h3Config.health.comfyui,
            preset_count: h3Config.health.preset_count,
            billing: h3Config.health.billing
              ? {
                  charged: h3Config.health.billing.charged,
                  cost: h3Config.health.billing.cost,
                  currency: h3Config.health.billing.currency,
                  cost_model: h3Config.health.billing.cost_model,
                }
              : null,
            queue: h3Config.health.queue
              ? {
                  paused: h3Config.health.queue.paused,
                  pending: h3Config.health.queue.pending,
                  running: h3Config.health.queue.running,
                  max_pending_jobs: h3Config.health.queue.max_pending_jobs,
                  active: h3Config.health.queue.active,
                  max_active_jobs: h3Config.health.queue.max_active_jobs,
                }
              : null,
            checked_at: h3Config.health.checked_at,
          }
        : null,
    },
  }, {
    headers: {
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}
