import {
  AlertTriangle,
  BookOpen,
  Clapperboard,
  Cpu,
  HelpCircle,
  KeyRound,
  Languages,
  Sparkles,
} from 'lucide-react';
import { PROVIDER_CATALOG } from '../shared/models.ts';

export function HelpCenterView() {
  return (
    <div className="space-y-6 max-w-5xl">
      <section className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-6 space-y-2">
        <div className="flex items-center gap-2">
          <HelpCircle className="w-5 h-5 text-sky-400" />
          <h2 className="font-display text-lg font-semibold text-white">
            AI Video Studio Help Center
          </h2>
        </div>
        <p className="text-sm text-slate-400 leading-relaxed">
          Guides for configuring multi-model AI video providers, writing Tamil and English prompts, preparing Image-to-Video reference frames, and diagnosing API or billing errors.
        </p>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sky-400">
            <Languages className="w-4 h-4" />
            <h3 className="font-display text-base font-semibold text-white">
              English &amp; Tamil Prompt Writing
            </h3>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Both Text-to-Video and the AI Prompt Enhancer support prompts written in English or Tamil (தமிழ்). Use the Prompt Enhancer to translate and expand simple concepts into full cinematic camera and lighting direction while keeping the original meaning intact.
          </p>
          <div className="rounded-xl bg-[#060911] border border-white/[0.07] p-3 text-xs text-slate-300 space-y-1.5">
            <p className="text-slate-500 font-medium">Example Tamil Prompt:</p>
            <p>
              &ldquo;அதிகாலை மூடுபனியில் மலைப்பாதையில் செல்லும் பழமையான ரயில், சூரிய ஒளி, மெதுவான ட்ரோன் கேமரா காட்சி.&rdquo;
            </p>
          </div>
        </section>

        <section className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sky-400">
            <Clapperboard className="w-4 h-4" />
            <h3 className="font-display text-base font-semibold text-white">
              Image-to-Video Requirements
            </h3>
          </div>
          <ul className="text-xs text-slate-400 space-y-2 leading-relaxed">
            <li>· Accepted formats: JPG, JPEG, PNG, and WEBP up to 10 MB per upload.</li>
            <li>· Match the target aspect ratio (16:9 Landscape, 9:16 Portrait, or 1:1 Square) supported by your chosen provider.</li>
            <li>· Focus the motion prompt on camera movement, subject motion, wind, light shifts, and pacing rather than re-describing static objects.</li>
          </ul>
        </section>

        <section className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sky-400">
            <Cpu className="w-4 h-4" />
            <h3 className="font-display text-base font-semibold text-white">
              Free vs. Paid Provider Tiers
            </h3>
          </div>
          <div className="divide-y divide-white/[0.06] text-xs">
            {PROVIDER_CATALOG.map((p) => (
              <div key={p.providerId} className="py-2 flex items-center justify-between gap-2">
                <span className="text-slate-200 font-medium">{p.providerName}</span>
                <span
                  className={
                    p.pricingTier === 'free-tier-limited' ? 'text-sky-300' : 'text-amber-300'
                  }
                >
                  {p.pricingLabel}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sky-400">
            <AlertTriangle className="w-4 h-4" />
            <h3 className="font-display text-base font-semibold text-white">
              Troubleshooting Errors
            </h3>
          </div>
          <ul className="text-xs text-slate-400 space-y-2 leading-relaxed">
            <li className="flex items-start gap-2">
              <KeyRound className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-200">API Key Missing / Invalid:</strong> Ask an administrator to save a valid credential in API Configuration or configure environment secrets.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-200">Billing or Quota Exceeded:</strong> Commercial video APIs (Google Veo, Runway, Kling, Luma, Pika) require funded API billing. Switch to another configured provider directly from the error prompt.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <BookOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-200">Safety Filter Rejection:</strong> Rephrase sensitive subjects or remove restricted names before retrying.
              </span>
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
