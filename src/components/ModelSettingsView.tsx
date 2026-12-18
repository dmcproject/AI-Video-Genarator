import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  KeyRound,
  Lock,
  Power,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import type { DashboardSection, ProviderId, ProviderStatusSummary } from '../shared/types.ts';

interface ModelSettingsViewProps {
  providers: ProviderStatusSummary[];
  isAdmin: boolean;
  onToggleProvider: (providerId: ProviderId, enabled: boolean) => Promise<void>;
  onNavigate: (section: DashboardSection) => void;
}

export function ModelSettingsView({
  providers,
  isAdmin,
  onToggleProvider,
  onNavigate,
}: ModelSettingsViewProps) {
  const [updatingId, setUpdatingId] = useState<ProviderId | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleToggle = async (providerId: ProviderId, nextEnabled: boolean) => {
    setError(null);
    setUpdatingId(providerId);
    try {
      await onToggleProvider(providerId, nextEnabled);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update provider state.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-sky-400" />
            <h2 className="font-display text-lg font-semibold text-white">
              AI Video Provider &amp; Model Catalog
            </h2>
          </div>
          <p className="text-xs text-slate-400 max-w-2xl">
            Inspect model capabilities, pricing classifications, supported aspect ratios, resolutions, and API readiness. Only configured and enabled providers appear in the video generation selector.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => onNavigate('api-config')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] transition-colors whitespace-nowrap shrink-0"
          >
            <KeyRound className="w-4 h-4 text-sky-400" />
            <span>Manage API Keys</span>
          </button>
        )}
      </section>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5">
        {providers.map((provider) => {
          const isToggling = updatingId === provider.providerId;
          return (
            <section
              key={provider.providerId}
              className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] overflow-hidden"
            >
              <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.07]">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="font-display text-base font-semibold text-white">
                      {provider.providerName}
                    </h3>
                    <span
                      className={`text-xs font-medium ${
                        provider.available
                          ? 'text-emerald-400'
                          : !provider.enabled
                            ? 'text-slate-500'
                            : 'text-amber-400'
                      }`}
                    >
                      ·{' '}
                      {provider.available
                        ? 'Available'
                        : !provider.enabled
                          ? 'Disabled by Admin'
                          : 'API Key Required'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Tier: {provider.pricingLabel}
                    {provider.configured && provider.maskedKey
                      ? ` · Key: ${provider.maskedKey} (${provider.source === 'env' ? 'Environment' : 'Encrypted Vault'})`
                      : ' · No credential saved'}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {isAdmin ? (
                    <button
                      type="button"
                      disabled={isToggling}
                      onClick={() => void handleToggle(provider.providerId, !provider.enabled)}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                        provider.enabled
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                          : 'bg-white/[0.05] text-slate-400 border-white/[0.1] hover:text-white'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>
                        {isToggling
                          ? 'Updating…'
                          : provider.enabled
                            ? 'Enabled'
                            : 'Disabled'}
                      </span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                      <Lock className="w-3.5 h-3.5" />
                      <span>{provider.enabled ? 'Enabled' : 'Disabled'}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.06] text-[11px] font-medium text-slate-500">
                      <th className="py-3 px-5">Model</th>
                      <th className="py-3 px-4 whitespace-nowrap">Classification</th>
                      <th className="py-3 px-4 whitespace-nowrap">Supported Modes</th>
                      <th className="py-3 px-4 whitespace-nowrap">Aspect Ratios</th>
                      <th className="py-3 px-4 whitespace-nowrap">Resolutions</th>
                      <th className="py-3 px-4 whitespace-nowrap">Durations</th>
                      <th className="py-3 px-5 text-right whitespace-nowrap">Est. Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] text-xs">
                    {provider.models.map((model) => (
                      <tr key={model.id} className="hover:bg-white/[0.015]">
                        <td className="py-3.5 px-5 min-w-[220px]">
                          <div className="font-medium text-white flex items-center gap-1.5">
                            {provider.available ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <ShieldCheck className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                            )}
                            <span>{model.name}</span>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                            {model.description}
                          </p>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={
                              model.pricingTier === 'free-tier-limited'
                                ? 'text-sky-300 font-medium'
                                : 'text-amber-300 font-medium'
                            }
                          >
                            {model.pricingTier === 'free-tier-limited'
                              ? 'Free Tier (Rate-Limited)'
                              : 'Paid API'}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-slate-300 whitespace-nowrap">
                          {model.supportedModes
                            .map((m) => (m === 'text-to-video' ? 'Text to Video' : 'Image to Video'))
                            .join(' · ')}
                        </td>

                        <td className="py-3.5 px-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                          {model.supportedAspectRatios.join(' · ')}
                        </td>

                        <td className="py-3.5 px-4 font-mono uppercase text-slate-300 whitespace-nowrap">
                          {model.supportedResolutions.join(' · ')}
                        </td>

                        <td className="py-3.5 px-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                          {model.supportedDurations.join(' · ')}
                        </td>

                        <td className="py-3.5 px-5 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                          {model.estimatedCostPerVideoUsd === null
                            ? 'Provider metered'
                            : model.estimatedCostPerVideoUsd === 0
                              ? '$0.00 (Free quota)'
                              : `$${model.estimatedCostPerVideoUsd.toFixed(2)} / clip`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
