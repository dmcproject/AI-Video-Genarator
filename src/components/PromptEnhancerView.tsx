import { AlertCircle, ArrowRight, Check, Copy, Loader2, Wand2 } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../lib/apiClient.ts';
import type { GenerationMode, PromptEnhanceStyle } from '../shared/types.ts';

interface PromptEnhancerViewProps {
  isSignedIn: boolean;
  onSignIn: () => void;
  onUsePromptInVideo: (prompt: string, mode: GenerationMode) => void;
}

const ENHANCE_MODES: Array<{ id: PromptEnhanceStyle; label: string; desc: string }> = [
  { id: 'simple', label: 'Simple Enhancement', desc: 'Clean, direct improvement preserving original wording.' },
  { id: 'cinematic', label: 'Cinematic', desc: 'Dramatic film lighting, depth of field, and epic pacing.' },
  { id: 'realistic', label: 'Realistic Video', desc: 'Authentic real-world physics, textures, and natural motion.' },
  { id: 'animation', label: 'Animation', desc: 'Stylized 3D/2D animation aesthetics and expressive motion.' },
  { id: 'advertisement', label: 'Advertisement', desc: 'Polished commercial framing and product hero lighting.' },
  { id: 'documentary', label: 'Documentary', desc: 'Observational realism with grounded environmental audio.' },
  { id: 'camera', label: 'Camera Instructions', desc: 'Detailed lens focal length, dolly, crane, and focus pulls.' },
];

export function PromptEnhancerView({
  isSignedIn,
  onSignIn,
  onUsePromptInVideo,
}: PromptEnhancerViewProps) {
  const [sourcePrompt, setSourcePrompt] = useState('');
  const [enhancedPrompt, setEnhancedPrompt] = useState('');
  const [style, setStyle] = useState<PromptEnhanceStyle>('cinematic');
  const [language, setLanguage] = useState<'en' | 'ta'>('en');
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleEnhance = async () => {
    setError(null);
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    if (!sourcePrompt.trim()) {
      setError('Enter a simple idea in English or Tamil to enhance.');
      return;
    }
    setIsEnhancing(true);
    try {
      const res = await apiFetch('/api/prompts/enhance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: sourcePrompt.trim(),
          style,
          language,
          mode: 'text-to-video',
        }),
      });
      const data = (await res.json()) as { enhancedPrompt?: string; message?: string };
      if (!res.ok || !data.enhancedPrompt) {
        setError(data.message || 'Prompt enhancement failed.');
        return;
      }
      setEnhancedPrompt(data.enhancedPrompt);
    } catch {
      setError('Network error while enhancing prompt.');
    } finally {
      setIsEnhancing(false);
    }
  };

  const handleCopy = async () => {
    if (!enhancedPrompt) return;
    await navigator.clipboard.writeText(enhancedPrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-6 rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Gemini AI Prompt Enhancer
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Supports English and Tamil input across 7 directing presets.
            </p>
          </div>
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#060911] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                language === 'en' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLanguage('ta')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                language === 'ta' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              தமிழ்
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-400">Enhancement Style</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ENHANCE_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setStyle(m.id)}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  style === m.id
                    ? 'bg-sky-500/15 border-sky-400 text-white'
                    : 'bg-[#060911] border-white/[0.08] text-slate-300 hover:border-white/[0.18]'
                }`}
              >
                <div className="text-xs font-semibold">{m.label}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">{m.desc}</div>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="enhancer-source" className="block text-xs font-medium text-slate-400 mb-1.5">
            Your Idea (English or Tamil)
          </label>
          <textarea
            id="enhancer-source"
            rows={4}
            value={sourcePrompt}
            onChange={(e) => setSourcePrompt(e.target.value)}
            placeholder={
              language === 'ta'
                ? 'உங்கள் வீடியோ யோசனையை இங்கே உள்ளிடவும்...'
                : 'e.g. A futuristic motorcycle driving through rain in Tokyo at night...'
            }
            className="w-full px-3.5 py-3 rounded-xl bg-[#060911] border border-white/[0.1] text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
          />
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleEnhance}
          disabled={isEnhancing}
          className="w-full py-3 px-5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-sky-500 via-indigo-600 to-violet-600 hover:from-sky-400 hover:to-violet-500 disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {isEnhancing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Enhancing Prompt…</span>
            </>
          ) : (
            <>
              <Wand2 className="w-4 h-4" />
              <span>Enhance Prompt with Gemini</span>
            </>
          )}
        </button>
      </section>

      <section className="lg:col-span-6 rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-white">
            Editable Enhanced Prompt
          </h3>
          {enhancedPrompt && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-slate-300 bg-white/[0.06] hover:bg-white/[0.12]"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          )}
        </div>

        <textarea
          rows={10}
          value={enhancedPrompt}
          onChange={(e) => setEnhancedPrompt(e.target.value)}
          placeholder="Your professionally crafted cinematic prompt will appear here. You can edit any details before sending it to a video provider..."
          className="w-full px-3.5 py-3 rounded-xl bg-[#060911] border border-white/[0.1] text-sm text-white leading-relaxed placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
        />

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={!enhancedPrompt.trim()}
            onClick={() => onUsePromptInVideo(enhancedPrompt, 'image-to-video')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-white bg-white/[0.07] hover:bg-white/[0.13] disabled:opacity-40"
          >
            <span>Send to Image to Video</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!enhancedPrompt.trim()}
            onClick={() => onUsePromptInVideo(enhancedPrompt, 'text-to-video')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 disabled:opacity-40"
          >
            <span>Send to Text to Video</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>
    </div>
  );
}
