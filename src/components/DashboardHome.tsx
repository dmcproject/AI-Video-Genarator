import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  DollarSign,
  Film,
  Image as ImageIcon,
  KeyRound,
  Music,
  Sparkles,
  Type,
  Wand2,
} from 'lucide-react';
import type {
  DashboardSection,
  HistoryEntry,
  ProviderStatusSummary,
  VideoRecord,
} from '../shared/types.ts';

interface DashboardHomeProps {
  isAdmin: boolean;
  isSignedIn: boolean;
  videos: VideoRecord[];
  history: HistoryEntry[];
  providers: ProviderStatusSummary[];
  onNavigate: (section: DashboardSection) => void;
  onPlayVideo: (video: VideoRecord) => void;
  onSignIn: () => void;
}

export function DashboardHome({
  isAdmin,
  isSignedIn,
  videos,
  history,
  providers,
  onNavigate,
  onPlayVideo,
  onSignIn,
}: DashboardHomeProps) {
  const totalGenerated = history.length;
  const successfulCount = history.filter((h) => h.status === 'completed').length;
  const failedCount = history.filter((h) => h.status === 'failed').length;
  const activeProviders = providers.filter((p) => p.available);
  const estimatedSpend = history.reduce(
    (sum, item) => sum + (item.status === 'completed' ? item.estimatedCostUsd || 0 : 0),
    0
  );

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#0B1120] via-[#0B0E18] to-[#170F2B] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
            Multi-Model AI Video Production Studio
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Create cinematic videos from English or Tamil prompts, animate still frames, craft voiceovers, generate studio artwork, and manage multiple AI providers from one unified workspace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {!isSignedIn ? (
            <button
              type="button"
              onClick={onSignIn}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-sky-500 via-indigo-600 to-violet-600 hover:from-sky-400 hover:to-violet-500 transition-colors whitespace-nowrap"
            >
              Sign In to Start Creating
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onNavigate('auto-creator')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-sky-500 via-indigo-600 to-violet-600 hover:from-sky-400 hover:to-violet-500 transition-colors whitespace-nowrap"
              >
                <Wand2 className="w-4 h-4" />
                <span>Automatic AI Video Creator</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('text-to-video')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium text-white bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] transition-colors whitespace-nowrap"
              >
                <Type className="w-4 h-4 text-sky-400" />
                <span>Text to Video</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('image-to-video')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium text-white bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] transition-colors whitespace-nowrap"
              >
                <ImageIcon className="w-4 h-4 text-sky-400" />
                <span>Image to Video</span>
              </button>
            </>
          )}
        </div>
      </section>

      {/* Metrics & Admin Analytics Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-xl border border-white/[0.08] bg-[#0B0F1A] p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Generations</span>
            <Activity className="w-4 h-4 text-sky-400" />
          </div>
          <p className="font-display text-2xl font-bold text-white tabular-nums">
            {totalGenerated}
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0B0F1A] p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Successful</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="font-display text-2xl font-bold text-white tabular-nums">
            {successfulCount}
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0B0F1A] p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Failed</span>
            <AlertCircle className="w-4 h-4 text-rose-400" />
          </div>
          <p className="font-display text-2xl font-bold text-white tabular-nums">
            {failedCount}
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0B0F1A] p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active Providers</span>
            <Cpu className="w-4 h-4 text-violet-400" />
          </div>
          <p className="font-display text-2xl font-bold text-white tabular-nums">
            {activeProviders.length} / {providers.length}
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0B0F1A] p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Est. API Spend</span>
            <DollarSign className="w-4 h-4 text-amber-400" />
          </div>
          <p className="font-display text-2xl font-bold text-white tabular-nums">
            ${estimatedSpend.toFixed(2)}
          </p>
        </div>
      </section>

      {/* Studio Quick Modules + Provider Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-xl border border-white/[0.08] bg-[#0B0F1A] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-white">
              Creative Studio Modules
            </h3>
            <span className="text-xs text-slate-500">Gemini &amp; Multi-Provider</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              {
                id: 'prompt-enhancer' as DashboardSection,
                title: 'AI Prompt Enhancer',
                desc: 'Refine Tamil or English prompts into cinematic camera direction.',
                icon: Sparkles,
              },
              {
                id: 'image-generator' as DashboardSection,
                title: 'AI Image Generator',
                desc: 'Generate concept stills and keyframes ready for Image-to-Video.',
                icon: ImageIcon,
              },
              {
                id: 'voice-generator' as DashboardSection,
                title: 'AI Voice Generator',
                desc: 'Synthesize multi-language voiceovers in English, Tamil, and more.',
                icon: Activity,
              },
              {
                id: 'background-music' as DashboardSection,
                title: 'Background Music',
                desc: 'Compose bespoke soundtracks and ambient beds via Lyria.',
                icon: Music,
              },
            ].map((mod) => {
              const Icon = mod.icon;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => onNavigate(mod.id)}
                  className="group text-left p-4 rounded-xl border border-white/[0.07] bg-[#080B13] hover:border-sky-500/40 transition-colors flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Icon className="w-4 h-4 text-sky-400" />
                      <ArrowRight className="w-3.5 h-3.5 text-slate-600 group-hover:text-sky-400 transition-colors" />
                    </div>
                    <p className="text-sm font-semibold text-white">{mod.title}</p>
                    <p className="text-xs text-slate-400 leading-relaxed">{mod.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Provider Availability & Management */}
        <section className="lg:col-span-5 rounded-xl border border-white/[0.08] bg-[#0B0F1A] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-white">
              Provider Availability
            </h3>
            <button
              type="button"
              onClick={() => onNavigate(isAdmin ? 'api-config' : 'model-settings')}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:text-sky-300"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{isAdmin ? 'Configure Keys' : 'View Models'}</span>
            </button>
          </div>

          <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
            {providers.map((p) => (
              <div key={p.providerId} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">{p.providerName}</p>
                  <p className="text-xs text-slate-500 truncate">{p.pricingLabel}</p>
                </div>
                <span
                  className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                    p.available
                      ? 'text-emerald-400'
                      : !p.enabled
                        ? 'text-slate-500'
                        : 'text-amber-400'
                  }`}
                >
                  {p.available
                    ? 'Ready'
                    : !p.enabled
                      ? 'Disabled'
                      : 'Key Required'}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Recent Videos Strip */}
      <section className="rounded-xl border border-white/[0.08] bg-[#0B0F1A] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-white">
            Recent Generated Videos
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('my-videos')}
            className="text-xs font-medium text-sky-400 hover:text-sky-300"
          >
            View All Videos
          </button>
        </div>

        {videos.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">
            No generated videos yet. Launch Text to Video or Image to Video to create your first clip.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {videos.slice(0, 4).map((video) => (
              <button
                key={video.id}
                type="button"
                onClick={() => onPlayVideo(video)}
                className="group text-left rounded-xl overflow-hidden border border-white/[0.08] hover:border-sky-500/50 bg-[#080B13] transition-colors"
              >
                <div className="aspect-video bg-black flex items-center justify-center overflow-hidden">
                  {video.thumbnailUrl ? (
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                  ) : (
                    <Film className="w-7 h-7 text-slate-600" />
                  )}
                </div>
                <div className="p-3">
                  <p className="text-xs font-semibold text-white truncate">{video.title}</p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5 truncate">
                    {video.providerName} · {video.duration} · {video.aspectRatio}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
