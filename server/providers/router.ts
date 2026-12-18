import { PROVIDER_CATALOG, VIDEO_MODELS } from '../../src/shared/models.ts';
import type { ProviderId, ProviderStatusSummary } from '../../src/shared/types.ts';
import { maskSecretValue, readProviderEnabledMap, resolveProviderCredentials } from '../vault.ts';
import {
  HuggingFaceAdapter,
  KlingAdapter,
  LumaAdapter,
  PikaAdapter,
  RunwayAdapter,
} from './externalAdapters.ts';
import { GoogleVeoAdapter } from './googleVeoAdapter.ts';
import type { VideoProviderAdapter } from './types.ts';

const ADAPTERS: Record<ProviderId, VideoProviderAdapter> = {
  'google-veo': new GoogleVeoAdapter(),
  kling: new KlingAdapter(),
  runway: new RunwayAdapter(),
  luma: new LumaAdapter(),
  pika: new PikaAdapter(),
  huggingface: new HuggingFaceAdapter(),
};

export function getProviderAdapter(providerId: ProviderId): VideoProviderAdapter {
  const adapter = ADAPTERS[providerId];
  if (!adapter) {
    throw new Error(`Unsupported video provider: ${providerId}`);
  }
  return adapter;
}

export function getProviderStatuses(): ProviderStatusSummary[] {
  const enabledMap = readProviderEnabledMap();

  return PROVIDER_CATALOG.map((meta) => {
    const adapter = ADAPTERS[meta.providerId];
    const creds =
      meta.providerId === 'google-veo'
        ? resolveProviderCredentials('google-veo').source !== 'none'
          ? resolveProviderCredentials('google-veo')
          : resolveProviderCredentials('gemini')
        : resolveProviderCredentials(meta.providerId);

    const configured = adapter.isConfigured();
    const enabled = enabledMap[meta.providerId] !== false;
    const firstVal = Object.values(creds.fields)[0] ?? '';

    return {
      providerId: meta.providerId,
      providerName: meta.providerName,
      pricingTier: meta.pricingTier,
      pricingLabel: meta.pricingLabel,
      configured,
      enabled,
      available: configured && enabled,
      source: creds.source,
      maskedKey: firstVal ? maskSecretValue(firstVal) : undefined,
      models: VIDEO_MODELS.filter((m) => m.providerId === meta.providerId),
    };
  });
}

export function getSuggestedAlternativeProviders(
  excludeProviderId: ProviderId
): Array<{ providerId: ProviderId; providerName: string }> {
  return getProviderStatuses()
    .filter((p) => p.available && p.providerId !== excludeProviderId)
    .map((p) => ({ providerId: p.providerId, providerName: p.providerName }));
}
