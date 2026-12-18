import { AlertCircle, ArrowRight, Download, Image as ImageIcon, Loader2, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../lib/apiClient.ts';
import { IMAGE_GENERATION_MODELS } from '../shared/models.ts';
import type { GeneratedImageItem } from '../shared/types.ts';

interface ImageGeneratorViewProps {
  isSignedIn: boolean;
  onSignIn: () => void;
  onSendToImageToVideo: (image: GeneratedImageItem) => void;
}

export function ImageGeneratorView({
  isSignedIn,
  onSignIn,
  onSendToImageToVideo,
}: ImageGeneratorViewProps) {
  const [prompt, setPrompt] = useState('');
  const [modelId, setModelId] = useState<string>(IMAGE_GENERATION_MODELS[0].id);
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | '1:1'>('16:9');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [images, setImages] = useState<GeneratedImageItem[]>([]);

  const handleGenerate = async () => {
    setError(null);
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    if (!prompt.trim()) {
      setError('Please describe the image you want to generate.');
      return;
    }
    setIsGenerating(true);
    try {
      const res = await apiFetch('/api/images/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim(), modelId, aspectRatio }),
      });
      const data = (await res.json()) as { image?: GeneratedImageItem; message?: string };
      if (!res.ok || !data.image) {
        setError(data.message || 'Image generation failed.');
        return;
      }
      setImages((prev) => [data.image!, ...prev]);
    } catch {
      setError('Network error generating image.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">AI Image Generator</h2>
          <p className="text-xs text-slate-400 mt-1">
            Generate high-resolution concept stills or animate them directly in Image-to-Video.
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <label htmlFor="img-model" className="block text-xs font-medium text-slate-400 mb-1.5">
              Image Model
            </label>
            <select
              id="img-model"
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#060911] border border-white/[0.1] text-sm text-white"
            >
              {IMAGE_GENERATION_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.pricingLabel})
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-400 mb-1.5">Aspect Ratio</span>
            <div className="grid grid-cols-3 gap-2">
              {(['16:9', '9:16', '1:1'] as const).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setAspectRatio(ratio)}
                  className={`py-2 px-3 rounded-lg border text-xs font-mono ${
                    aspectRatio === ratio
                      ? 'bg-sky-500/20 border-sky-400 text-white'
                      : 'bg-[#060911] border-white/[0.09] text-slate-400 hover:text-white'
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="img-prompt" className="block text-xs font-medium text-slate-400 mb-1.5">
              Image Prompt
            </label>
            <textarea
              id="img-prompt"
              rows={5}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe the scene, subject, lighting, and framing..."
              className="w-full px-3.5 py-3 rounded-xl bg-[#060911] border border-white/[0.1] text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleGenerate}
          disabled={isGenerating}
          className="w-full py-3 px-5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-sky-500 via-indigo-600 to-violet-600 hover:from-sky-400 hover:to-violet-500 disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {isGenerating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Generating Image…</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>Generate Image</span>
            </>
          )}
        </button>
      </section>

      <section className="lg:col-span-7 space-y-4">
        {images.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] py-20 px-6 text-center space-y-3">
            <ImageIcon className="w-8 h-8 text-sky-400 mx-auto" />
            <h3 className="font-display text-base font-semibold text-white">
              Generated Stills Appear Here
            </h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Create studio keyframes and click Animate in Image-to-Video to turn any generated image into motion.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {images.map((img) => (
              <div
                key={img.id}
                className="rounded-xl border border-white/[0.08] bg-[#0B0F1A] overflow-hidden flex flex-col"
              >
                <div className="aspect-video bg-black flex items-center justify-center overflow-hidden">
                  <img
                    src={img.dataUrl}
                    alt={img.prompt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="p-3.5 space-y-3">
                  <p className="text-xs text-slate-300 line-clamp-2">{img.prompt}</p>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.07]">
                    <a
                      href={img.dataUrl}
                      download={`ai-studio-image-${img.id.slice(0, 8)}.png`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.12]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => onSendToImageToVideo(img)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500"
                    >
                      <span>Animate</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
