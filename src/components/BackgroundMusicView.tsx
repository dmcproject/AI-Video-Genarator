import { AlertCircle, Download, Loader2, Music } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../lib/apiClient.ts';
import { MUSIC_MODELS } from '../shared/models.ts';
import type { GeneratedAudioItem } from '../shared/types.ts';

interface BackgroundMusicViewProps {
  isSignedIn: boolean;
  onSignIn: () => void;
}

const MUSIC_PRESETS = [
  {
    label: 'Cinematic Orchestra',
    prompt: 'A sweeping 60-second cinematic orchestral score with warm strings, subtle French horns, and building emotional momentum, no vocals.',
  },
  {
    label: 'Ambient Sci-Fi Pulse',
    prompt: 'Atmospheric dark ambient electronic soundscape with deep analog synth pads and soft rhythmic pulses, 90 BPM, instrumental.',
  },
  {
    label: 'Acoustic Documentary',
    prompt: 'Gentle acoustic guitar and soft felt piano underscore for an uplifting travel documentary, warm organic mix, instrumental.',
  },
];

export function BackgroundMusicView({ isSignedIn, onSignIn }: BackgroundMusicViewProps) {
  const [prompt, setPrompt] = useState('');
  const [modelId, setModelId] = useState<string>(MUSIC_MODELS[0].id);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracks, setTracks] = useState<GeneratedAudioItem[]>([]);

  const handleGenerate = async () => {
    setError(null);
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    if (!prompt.trim()) {
      setError('Describe the musical mood, tempo, and instruments.');
      return;
    }

    setIsGenerating(true);
    try {
      const res = await apiFetch('/api/music/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim(), modelId }),
      });
      const data = (await res.json()) as { audio?: GeneratedAudioItem; message?: string };
      if (!res.ok || !data.audio) {
        setError(data.message || 'Music generation failed.');
        return;
      }
      setTracks((prev) => [data.audio!, ...prev]);
    } catch {
      setError('Network error generating background music.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#0B0F1A] p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            AI Background Music
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Compose custom instrumental underscores using Google Lyria (requires billing-enabled Gemini key).
          </p>
        </div>

        <div>
          <label htmlFor="music-model" className="block text-xs text-slate-400 mb-1.5">
            Audio Provider Model
          </label>
          <select
            id="music-model"
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#060911] border border-white/[0.1] text-sm text-white"
          >
            {MUSIC_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.pricingLabel})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="music-prompt" className="block text-xs text-slate-400 mb-1.5">
            Music Prompt
          </label>
          <textarea
            id="music-prompt"
            rows={5}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe genre, instruments, tempo, and mood..."
            className="w-full px-3.5 py-3 rounded-xl bg-[#060911] border border-white/[0.1] text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
          />
          <div className="flex flex-wrap gap-2 mt-2">
            {MUSIC_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setPrompt(preset.prompt)}
                className="px-2.5 py-1 rounded-md text-xs text-slate-300 bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07]"
              >
                {preset.label}
              </button>
            ))}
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
              <span>Composing Music…</span>
            </>
          ) : (
            <>
              <Music className="w-4 h-4" />
              <span>Generate Music Track</span>
            </>
          )}
        </button>
      </section>

      <section className="lg:col-span-7 space-y-4">
        {tracks.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A] py-20 px-6 text-center space-y-3">
            <Music className="w-8 h-8 text-sky-400 mx-auto" />
            <h3 className="font-display text-base font-semibold text-white">
              Soundtracks &amp; Score Beds
            </h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Generated tracks can be previewed inline and downloaded for video editing.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {tracks.map((track) => (
              <div
                key={track.id}
                className="rounded-xl border border-white/[0.08] bg-[#0B0F1A] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{track.title}</p>
                    <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">
                      {track.promptOrText}
                    </p>
                  </div>
                  <a
                    href={track.dataUrl}
                    download={`music-${track.id.slice(0, 8)}.mp3`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-white/[0.07] hover:bg-white/[0.14] shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                </div>
                <audio controls src={track.dataUrl} className="w-full h-10" />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
